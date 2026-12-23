import {
  ApplicationError,
  ConflictError,
  UnavailableError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, asc, desc, eq, sql } from "drizzle-orm"
import { reviewSheetRevisions, reviewSheets } from "@open-base/core/database/schema/talent/review"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { ReviewCommandValue } from "@open-base/core/talent/review/domain/values/review-command.value"
import { z } from "zod"
import { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"

/** 保存したJSONの形。目標や評価の内容の検証はEntityが行う。 */
const rowSchema = z.strictObject({
  id: z.string(),
  cycle_id: z.string(),
  owner_account_id: z.string(),
  employee_id: z.string(),
  revision: z.number(),
  status: z.enum([
    "draft",
    "goals_pending",
    "goals_returned",
    "goals_rejected",
    "goals_approved",
    "evaluation_pending",
    "evaluation_returned",
    "evaluation_rejected",
    "finalized",
    "cancelled",
  ]),
  goals: z.array(
    z.strictObject({
      id: z.string(),
      title: z.string(),
      success_criteria: z.string(),
      weight: z.number(),
      section_key: z.string().optional(),
    }),
  ),
  evaluation_policy: z.unknown().optional(),
  self_assessments: z.array(
    z.strictObject({
      goal_id: z.string(),
      score: z.number(),
      comment: z.string(),
      actual: z.string(),
    }),
  ),
  approval: z
    .strictObject({
      number: z.number(),
      proposal_id: z.string(),
      case_id: z.string(),
      phase: z.enum(["goals", "evaluation"]),
    })
    .nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})

/** 評価シートの現在の版と、版ごとの変更不能な履歴を保存する。 */
export class ReviewSheetRepository {
  constructor(private readonly c: Context) {}

  async find(id: string) {
    const row = (
      await this.c.var.database
        .select({ snapshotJson: reviewSheets.snapshotJson })
        .from(reviewSheets)
        .where(eq(reviewSheets.id, id))
        .limit(1)
    )[0]

    return row === undefined ? null : this.toEntity(row.snapshotJson)
  }

  async list(accountId: string, cycleId: string | undefined, all: boolean, limit = 50, offset = 0) {
    const rows = await this.c.var.database
      .select({ snapshotJson: reviewSheets.snapshotJson })
      .from(reviewSheets)
      .where(
        and(
          cycleId === undefined ? undefined : eq(reviewSheets.cycleId, cycleId),
          all ? undefined : eq(reviewSheets.ownerAccountId, accountId),
        ),
      )
      .orderBy(desc(reviewSheets.updatedAt), asc(reviewSheets.id))
      .limit(limit)
      .offset(offset)

    const records = []

    for (const row of rows) {
      const record = this.toEntity(row.snapshotJson)

      if (record instanceof ApplicationError) {
        return record
      }

      records.push(record)
    }

    return records
  }

  async replay(accountId: string, command: ReviewCommandValue) {
    const row = (
      await this.c.var.database
        .select({
          commandDigest: reviewSheetRevisions.commandDigest,
          snapshotJson: reviewSheetRevisions.snapshotJson,
        })
        .from(reviewSheetRevisions)
        .where(
          and(
            eq(reviewSheetRevisions.actorAccountId, accountId),
            eq(reviewSheetRevisions.idempotencyKey, command.idempotencyKey),
          ),
        )
        .limit(1)
    )[0]

    if (row === undefined) {
      return null
    }

    if (!command.hasDigest(row.commandDigest)) {
      return new ConflictError("idempotency_key_reused")
    }

    return this.toEntity(row.snapshotJson)
  }

  /** 権限と版が変わっていないことを確かめる。変わっていなければ null。 */
  async verify(guards: ReadonlyArray<D1PreparedStatement>): Promise<ConflictError | null> {
    try {
      await this.c.env.DB.batch([...guards])

      return null
    } catch (error) {
      return new ConflictError("review_authorization_changed", undefined, { cause: error })
    }
  }

  guard(id: string, revision: number) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (SELECT 1 FROM ${reviewSheets} WHERE ${reviewSheets.id} = ${id} AND ${reviewSheets.revision} = ${revision}) THEN 1 ELSE json_extract('{}', 'review_revision_conflict') END`,
    )
  }

  statements(
    accountId: string,
    sheet: ReviewSheetEntity,
    expectedRevision: number,
    command: ReviewCommandValue,
    reflection?:
      | { kind: "submission"; seriesId: string }
      | { kind: "decision"; caseId: string; phase: "goals" | "evaluation" },
  ) {
    const db = this.c.env.DB,
      data = this.toRow(sheet)

    const audit = this.c.var.auditContext

    if (!audit) {
      return new UnavailableError("review_audit_unavailable")
    }

    const snapshot = JSON.stringify(data)
    let expression = sql`${snapshot}`

    if (reflection?.kind === "submission") {
      // 申請の番号は System が採番する。同じバッチで採番された番号を記録へ写す。
      expression = sql`json_set(${snapshot}, '$.approval.number', (SELECT number FROM system_proposal_numbers WHERE series_id = ${reflection.seriesId}))`
    } else if (reflection?.kind === "decision") {
      const approved = reflection.phase === "goals" ? "goals_approved" : "finalized"

      expression = sql`json_set(${snapshot}, '$.status', (SELECT CASE status WHEN 'approved' THEN ${approved} WHEN 'returned' THEN ${`${reflection.phase}_returned`} WHEN 'rejected' THEN ${`${reflection.phase}_rejected`} ELSE ${`${reflection.phase}_pending`} END FROM system_cases WHERE id = ${reflection.caseId}))`
    }

    const write =
      expectedRevision === 0
        ? sql`WITH snapshot(value) AS (SELECT ${expression})
          INSERT INTO ${reviewSheets} (id, cycle_id, owner_account_id, employee_id, revision, status, snapshot_json, created_at, updated_at)
          SELECT json_extract(value, '$.id'), json_extract(value, '$.cycle_id'), json_extract(value, '$.owner_account_id'), json_extract(value, '$.employee_id'), json_extract(value, '$.revision'), json_extract(value, '$.status'), value, json_extract(value, '$.created_at'), json_extract(value, '$.updated_at') FROM snapshot`
        : sql`WITH snapshot(value) AS (SELECT ${expression})
          UPDATE ${reviewSheets} SET (revision, status, snapshot_json, updated_at) =
          (SELECT json_extract(value, '$.revision'), json_extract(value, '$.status'), value, json_extract(value, '$.updated_at') FROM snapshot)
          WHERE id = ${data.id} AND revision = ${expectedRevision}`

    return [
      toD1Statement(db, write),
      abortWhenPreviousStatementChangedNoRows(db),
      toD1Statement(
        db,
        sql`INSERT INTO ${reviewSheetRevisions}
      (sheet_id, revision, actor_account_id, operation, reason, detail_json, snapshot_json, command_digest, idempotency_key, request_id, created_at)
      SELECT id, revision, ${accountId}, ${command.operation}, ${command.reason}, ${JSON.stringify(command.detail)}, snapshot_json, ${command.digest}, ${command.idempotencyKey}, ${audit.requestId}, updated_at FROM ${reviewSheets} WHERE id = ${data.id} AND revision = ${data.revision}`,
      ),
    ]
  }

  /**
   * `reveal` は同じ冪等キーの再送で前の結果を返す前に呼び、今もシートを読めることを確かめる文を返す。読めなければ
   * その失敗を返し、前の結果を返さない。
   */
  async save(
    accountId: string,
    sheet: ReviewSheetEntity,
    expectedRevision: number,
    command: ReviewCommandValue,
    guards: ReadonlyArray<D1PreparedStatement>,
    reveal: () => Promise<ReadonlyArray<D1PreparedStatement> | ApplicationError>,
  ) {
    const verified = async () => {
      const replay = await this.replay(accountId, command)

      if (replay === null || replay instanceof ApplicationError) {
        return replay
      }

      const revealed = await reveal()

      if (revealed instanceof ApplicationError) {
        return revealed
      }

      return (await this.verify([...guards, ...revealed])) ?? replay
    }

    const replay = await verified()

    if (replay !== null) {
      return replay
    }

    try {
      const statements = this.statements(accountId, sheet, expectedRevision, command)

      if (statements instanceof ApplicationError) {
        throw statements
      }

      await this.c.env.DB.batch([...guards, ...statements])
    } catch (error) {
      return (
        (await verified()) ??
        new ConflictError("review_write_conflict", undefined, { cause: error })
      )
    }

    return sheet
  }

  async history(id: string, limit = 50, offset = 0) {
    const t = reviewSheetRevisions

    const rows = await this.c.var.database
      .select({
        revision: t.revision,
        actor_account_id: t.actorAccountId,
        operation: t.operation,
        reason: t.reason,
        detail_json: t.detailJson,
        snapshot_json: t.snapshotJson,
        request_id: t.requestId,
        created_at: t.createdAt,
      })
      .from(t)
      .where(eq(t.sheetId, id))
      .orderBy(asc(t.revision))
      .limit(limit)
      .offset(offset)

    const revisions = []

    for (const source of rows) {
      const sheet = this.toEntity(source.snapshot_json)

      if (sheet instanceof ApplicationError) {
        return sheet
      }

      const detail: unknown = JSON.parse(source.detail_json)

      revisions.push({
        ...omitKeys(source, ["detail_json", "snapshot_json"]),
        detail,
        sheet,
      })
    }

    return revisions
  }

  private toEntity(snapshotJson: string): ReviewSheetEntity | UnprocessableError {
    const row = rowSchema.safeParse(JSON.parse(snapshotJson))

    if (!row.success) {
      return new UnprocessableError("invalid_sheet", undefined, { cause: row.error })
    }

    return ReviewSheetEntity.restore({
      id: row.data.id,
      cycleId: row.data.cycle_id,
      ownerAccountId: row.data.owner_account_id,
      employeeId: row.data.employee_id,
      revision: row.data.revision,
      status: row.data.status,
      goals: row.data.goals,
      evaluationPolicy: row.data.evaluation_policy,
      selfAssessments: row.data.self_assessments,
      approval: row.data.approval,
      createdAt: row.data.created_at,
      updatedAt: row.data.updated_at,
    })
  }

  private toRow(sheet: ReviewSheetEntity): z.infer<typeof rowSchema> {
    return {
      id: sheet.id,
      cycle_id: sheet.cycleId,
      owner_account_id: sheet.ownerAccountId,
      employee_id: sheet.employeeId,
      revision: sheet.revision,
      status: sheet.status,
      goals: sheet.goals,
      evaluation_policy: sheet.evaluationPolicy,
      self_assessments: sheet.selfAssessments,
      approval: sheet.approval,
      created_at: sheet.createdAt,
      updated_at: sheet.updatedAt,
    }
  }
}
