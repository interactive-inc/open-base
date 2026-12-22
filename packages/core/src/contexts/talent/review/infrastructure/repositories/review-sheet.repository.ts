import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/utils"
import { and, asc, desc, eq, sql } from "drizzle-orm"
import {
  reviewSheetRevisions,
  reviewSheets,
} from "@open-base/core/database/schema/talent/review/review"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { ReviewCommand } from "@open-base/core/talent/review/interface/ports/review-context"
import { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import { ReviewError } from "@open-base/core/talent/review/domain/errors"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"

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
    return row === undefined ? null : ReviewSheetEntity.restore(JSON.parse(row.snapshotJson))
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
    return rows.map((row) =>
      toReviewSheetRecord(ReviewSheetEntity.restore(JSON.parse(row.snapshotJson))),
    )
  }
  async replay(accountId: string, command: ReviewCommand) {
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
    if (row === undefined) return null
    if (row.commandDigest !== command.digest) throw new ReviewError(409, "idempotency_key_reused")
    return toReviewSheetRecord(ReviewSheetEntity.restore(JSON.parse(row.snapshotJson)))
  }
  async verify(guards: ReadonlyArray<D1PreparedStatement>) {
    try {
      await this.c.env.DB.batch([...guards])
    } catch {
      throw new ReviewError(409, "review_authorization_changed")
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
    command: ReviewCommand,
    reflection?:
      | { kind: "submission"; seriesId: string }
      | { kind: "decision"; caseId: string; phase: "goals" | "evaluation" },
  ) {
    const db = this.c.env.DB,
      data = toReviewSheetRecord(sheet)
    const audit = this.c.var.auditContext
    if (!audit) throw new ReviewError(503, "review_audit_unavailable")
    const snapshot = JSON.stringify(data)
    let expression = sql`${snapshot}`
    if (reflection?.kind === "submission") {
      // 申請の番号は System が採番する。同じバッチで採番された番号を記録へ写す。
      expression = sql`json_set(${snapshot}, '$.approval.number', (SELECT number FROM system_proposal_numbers WHERE series_id = ${reflection.seriesId}))`
    } else if (reflection?.kind === "decision") {
      const phase = reflection.phase
      const approved = phase === "goals" ? "goals_approved" : "finalized"
      expression = sql`json_set(${snapshot}, '$.status', (SELECT CASE status WHEN 'approved' THEN ${approved} WHEN 'returned' THEN ${`${phase}_returned`} WHEN 'rejected' THEN ${`${phase}_rejected`} ELSE ${`${phase}_pending`} END FROM system_cases WHERE id = ${reflection.caseId}))`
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
   * 投げ、前の結果を返さない。
   */
  async save(
    accountId: string,
    sheet: ReviewSheetEntity,
    expectedRevision: number,
    command: ReviewCommand,
    guards: ReadonlyArray<D1PreparedStatement>,
    reveal: () => Promise<ReadonlyArray<D1PreparedStatement>>,
  ) {
    const replay = await this.replay(accountId, command)
    if (replay !== null) {
      await this.verify([...guards, ...(await reveal())])
      return replay
    }
    try {
      await this.c.env.DB.batch([
        ...guards,
        ...this.statements(accountId, sheet, expectedRevision, command),
      ])
    } catch {
      const replay = await this.replay(accountId, command)
      if (replay !== null) {
        await this.verify([...guards, ...(await reveal())])
        return replay
      }
      throw new ReviewError(409, "review_write_conflict")
    }
    return toReviewSheetRecord(sheet)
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
    return rows.map((source) => ({
      ...omitKeys(source, ["detail_json", "snapshot_json"]),
      detail: JSON.parse(source.detail_json),
      snapshot: JSON.parse(source.snapshot_json),
    }))
  }
}

function toReviewSheetRecord(value: ReviewSheetEntity) {
  return {
    id: value.id,
    cycle_id: value.cycleId,
    owner_account_id: value.ownerAccountId,
    employee_id: value.employeeId,
    revision: value.revision,
    status: value.status,
    goals: value.goals,
    evaluation_policy: value.evaluationPolicy,
    self_assessments: value.selfAssessments,
    approval: value.approval,
    created_at: value.createdAt,
    updated_at: value.updatedAt,
  }
}
