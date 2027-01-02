import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"
import { SystemWorkAuthenticationValue } from "@open-base/core/work/task/domain/values/system-work-authentication.value"
import { SystemWorkHandoverValue } from "@open-base/core/work/task/domain/values/system-work-handover.value"
import { SystemWorkResultValue } from "@open-base/core/work/task/domain/values/system-work-result.value"
import { taskEvidence, taskRevisions, tasks } from "@open-base/core/database/schema/work/task"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemWorkItemEntity } from "@open-base/core/work/task/domain/entities/system-work-item.entity"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import type { SystemWorkAuthorization } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import { ActiveAccountIdsSql } from "@open-base/core/system/identity/interface/queries/active-account-ids-sql"
import { PayloadTooLargeError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"

const actorSchema = z.strictObject({
  accountId: z.string(),
  principalId: z.string(),
  kind: z.string(),
})

/** 作業の一つの版の保存の形。項目の順番も保存と監査で同じにする。 */
const snapshotSchema = z.strictObject({
  id: z.string(),
  revision: z.number(),
  commandId: z.string(),
  requestDigest: z.string(),
  action: z.enum([
    "create",
    "accept",
    "submit",
    "approve",
    "return",
    "request_handover",
    "accept_handover",
    "decline_handover",
    "cancel",
  ]),
  title: z.string(),
  instructions: z.string(),
  acceptanceCriteria: z.string(),
  dueAt: z.string().nullable(),
  previousRevisionId: z.string().nullable(),
  createdBy: actorSchema,
  createdAt: z.string(),
  assignee: actorSchema,
  accountable: actorSchema,
  state: z.enum(["offered", "active", "review_pending", "completed", "cancelled"]),
  result: z
    .strictObject({
      summary: z.string(),
      evidence: z.array(z.strictObject({ attachmentId: z.string(), sha256: z.string() })),
      id: z.string(),
      digest: z.string(),
      submittedAt: z.string(),
      submittedBy: actorSchema,
    })
    .nullable(),
  handover: z
    .strictObject({
      id: z.string(),
      to: actorSchema,
      requestedBy: actorSchema,
      requestedAt: z.string(),
      reason: z.string(),
    })
    .nullable(),
  actor: actorSchema,
  authentication: z.strictObject({
    tokenVersion: z.number(),
    credentialId: z.string().nullable(),
    stepUpGrantId: z.string().nullable(),
  }),
  recovery: z.boolean(),
  reason: z.string(),
  recordedAt: z.string(),
  auditEventId: z.string(),
})

type Snapshot = z.infer<typeof snapshotSchema>

type Row = Readonly<{ snapshot_json: string; access_command: string }>
const latest = sql`current.revision=(SELECT max(revision) FROM ${taskRevisions} WHERE work_item_id=current.work_item_id)`

/**
 * 依頼・成果・証拠・監査を同じtransactionで追記し、現在の参加者だけに履歴を開示する。読み書きする主体の資格は、
 * `c.var.revisions.access` の `guards` を同じバッチに並べて確かめる。断られた理由は、失敗の `cause` に残す。
 */
export class SystemWorkItemRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 管理者、責任者、担当者、引継ぎ先だけが現在の依頼を読める。 */
  private visible(authorization: SystemWorkAuthorization) {
    const admin = authorization.isAdmin ? 1 : 0
    const accountId = authorization.actor.accountId
    const principalId = authorization.actor.principalId

    return sql`(${admin}=1 OR (current.accountable_account_id=${accountId} AND current.accountable_principal_id=${principalId})
  OR (current.assignee_account_id=${accountId} AND current.assignee_principal_id=${principalId})
  OR (json_extract(current.snapshot_json,'$.handover.to.accountId')=${accountId} AND json_extract(current.snapshot_json,'$.handover.to.principalId')=${principalId}))`
  }

  prepareReadAssertion(
    authorization: SystemWorkAuthorization,
    commandId: string,
    readable = this.visible(authorization),
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
      SELECT 1 FROM ${taskRevisions} current WHERE ${latest} AND ${readable} AND current.command_id=${commandId})
      THEN 1 ELSE json_extract('{}','work_item_read_changed') END AS ok`,
    )
  }

  async findCurrent(authorization: SystemWorkAuthorization, id: string) {
    const records = await this.read(
      authorization,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.snapshot_json,current.command_id AS access_command
      FROM ${taskRevisions} current WHERE ${latest} AND ${this.visible(authorization)} AND current.work_item_id=${id}`,
      ),
    )

    return records instanceof Error ? records : (records.at(0) ?? null)
  }

  /** 引継ぎを辞退した人は参加者から外れる。命令を記録した本人には、最新の版が見えなくなっても、その命令の版を返す。 */
  async findCommand(authorization: SystemWorkAuthorization, commandId: string) {
    const readable = sql`(${this.visible(authorization)} OR EXISTS (
      SELECT 1 FROM ${taskRevisions} recorded WHERE recorded.work_item_id=current.work_item_id AND recorded.command_id=${commandId}
        AND recorded.actor_account_id=${authorization.actor.accountId} AND recorded.actor_principal_id=${authorization.actor.principalId}))`

    const records = await this.read(
      authorization,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT previous.snapshot_json,current.command_id AS access_command
      FROM ${taskRevisions} current JOIN ${taskRevisions} previous ON previous.work_item_id=current.work_item_id
      WHERE ${latest} AND ${readable} AND previous.command_id=${commandId}`,
      ),
      readable,
    )

    return records instanceof Error ? records : (records.at(0) ?? null)
  }

  /** 引継ぎ待ちの間は受取人、確認待ちなら責任者、それまでの作業は担当者の受信箱だけに出す。 */
  private inbox(authorization: SystemWorkAuthorization) {
    const accountId = authorization.actor.accountId
    const principalId = authorization.actor.principalId

    return sql`(
      (json_extract(current.snapshot_json,'$.handover.to.accountId')=${accountId}
        AND json_extract(current.snapshot_json,'$.handover.to.principalId')=${principalId})
      OR (json_extract(current.snapshot_json,'$.handover') IS NULL AND (
        (current.state IN ('offered','active') AND current.assignee_account_id=${accountId} AND current.assignee_principal_id=${principalId})
        OR (current.state='review_pending' AND current.accountable_account_id=${accountId} AND current.accountable_principal_id=${principalId})
      ))
    )`
  }

  async list(
    authorization: SystemWorkAuthorization,
    input: Readonly<{ after: string | null; limit: number; inbox?: boolean }>,
  ) {
    const readable = input.inbox ? this.inbox(authorization) : this.visible(authorization)

    return this.read(
      authorization,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.snapshot_json,current.command_id AS access_command
      FROM ${taskRevisions} current WHERE ${latest} AND ${readable}
      ${input.after === null ? sql`` : sql`AND current.work_item_id>${input.after}`}
      ORDER BY current.work_item_id LIMIT ${input.limit}`,
      ),
      readable,
    )
  }

  async history(
    authorization: SystemWorkAuthorization,
    input: Readonly<{ id: string; after: number; limit: number }>,
  ) {
    return this.read(
      authorization,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT previous.snapshot_json,current.command_id AS access_command
      FROM ${taskRevisions} current JOIN ${taskRevisions} previous ON previous.work_item_id=current.work_item_id
      WHERE ${latest} AND ${this.visible(authorization)} AND current.work_item_id=${input.id} AND previous.revision>${input.after}
      ORDER BY previous.revision LIMIT ${input.limit}`,
      ),
    )
  }

  private async read(
    authorization: SystemWorkAuthorization,
    statement: D1PreparedStatement,
    readable = this.visible(authorization),
  ): Promise<ReadonlyArray<SystemWorkItemEntity> | SystemWorkItemError> {
    const access = this.c.var.revisions.access

    try {
      const batch = await this.c.env.DB.batch<Row>([...access.guards, statement, ...access.guards])

      if (batch.length !== access.guards.length * 2 + 1 || batch.some((item) => !item.success)) {
        return new SystemWorkItemError("unavailable")
      }

      const rows = batch.at(access.guards.length)?.results

      if (rows === undefined) {
        return new SystemWorkItemError("unavailable")
      }

      const entities: SystemWorkItemEntity[] = []

      for (const row of rows) {
        const entity = this.toEntity(row.snapshot_json)

        if (entity instanceof Error || !(await entity.verifyResult())) {
          return new SystemWorkItemError("unavailable")
        }

        entities.push(entity)
      }

      const guards = [
        ...access.guards,
        ...rows.map((row) =>
          this.prepareReadAssertion(authorization, row.access_command, readable),
        ),
      ]

      const verified = await this.c.env.DB.batch(guards)

      if (verified.length !== guards.length || verified.some((item) => !item.success)) {
        return new SystemWorkItemError("unavailable")
      }

      return entities
    } catch (cause) {
      return this.failure(cause)
    }
  }

  async append(
    authorization: SystemWorkAuthorization,
    entity: SystemWorkItemEntity,
    before: SystemWorkItemEntity | null,
  ): Promise<void | SystemWorkItemError> {
    const value = entity
    const access = this.c.var.revisions.access

    if (!(await entity.verifyResult())) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.actor.accountId !== authorization.actor.accountId ||
      value.actor.principalId !== authorization.actor.principalId ||
      !value.authentication.equals(authorization.authentication)
    ) {
      return new SystemWorkItemError("forbidden")
    }

    try {
      const statements: D1PreparedStatement[] = [
        ...access.guards,
        ...this.prepareRecipientAssertion(value),
        ...access.audit({
          eventId: value.auditEventId,
          targetType: "system:work-item",
          targetId: value.id,
          revision: value.revision,
          action: `system.work.${value.action}`,
          before: before === null ? undefined : this.toAuditRecord(before),
          after: this.toAuditRecord(value),
        }),
      ]

      if (before === null) {
        statements.push(
          toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO ${tasks}
        (id,title,instructions,acceptance_criteria,created_by_account_id,created_by_principal_id,created_at,due_at,previous_revision_id)
        VALUES (${value.id},${value.title},${value.instructions},${value.acceptanceCriteria},${value.createdBy.accountId},${value.createdBy.principalId},${Date.parse(value.createdAt)},${value.dueAt === null ? null : Date.parse(value.dueAt)},${value.previousRevisionId})`,
          ),
          abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
        )
      }

      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${taskRevisions}
        (id,work_item_id,revision,command_id,action,state,actor_account_id,actor_principal_id,accountable_account_id,accountable_principal_id,
          assignee_account_id,assignee_principal_id,recorded_at,snapshot_json,audit_event_id)
        VALUES (${this.c.var.uuid()},${value.id},${value.revision},${value.commandId},${value.action},${value.state},${value.actor.accountId},${value.actor.principalId},${value.accountable.accountId},${value.accountable.principalId},${value.assignee.accountId},${value.assignee.principalId},${Date.parse(value.recordedAt)},${JSON.stringify(this.toSnapshot(value))},${value.auditEventId})`,
        ),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
        ...access.guards,
      )

      const batch = await this.c.env.DB.batch(statements)

      if (batch.length !== statements.length || batch.some((item) => !item.success)) {
        return new SystemWorkItemError("unavailable")
      }
    } catch (cause) {
      return this.failure(cause)
    }
  }

  /**
   * 作業を全ての版、証拠の記録、依頼の行ごと消す。読んだ最新の版が今も最新で、成果を
   * 承認した版が無く、読む人がまだ参加者であることを同じバッチで確かめる。後の作業が前の版として指す作業は、外部キーが
   * 削除を拒否する。証拠の添付そのものはSystemの添付として残る。
   */
  async delete(
    authorization: SystemWorkAuthorization,
    entity: SystemWorkItemEntity,
  ): Promise<void | SystemWorkItemError> {
    const value = entity
    const db = this.c.env.DB
    const access = this.c.var.revisions.access

    const statements = [
      ...access.guards,
      toD1Statement(
        db,
        sql`SELECT CASE WHEN EXISTS (
        SELECT 1 FROM ${taskRevisions} current WHERE ${latest} AND ${this.visible(authorization)}
          AND current.work_item_id=${value.id} AND current.revision=${value.revision})
        AND NOT EXISTS (SELECT 1 FROM ${taskRevisions} approved
          WHERE approved.work_item_id=${value.id} AND approved.action='approve')
        THEN 1 ELSE json_extract('{}','work_item_read_changed') END AS ok`,
      ),
      toD1Statement(
        db,
        sql`DELETE FROM ${taskEvidence} WHERE ${taskEvidence.workItemId}=${value.id}`,
      ),
      toD1Statement(
        db,
        sql`DELETE FROM ${taskRevisions} WHERE ${taskRevisions.workItemId}=${value.id}`,
      ),
      toD1Statement(db, sql`DELETE FROM ${tasks} WHERE ${tasks.id}=${value.id}`),
      abortWhenPreviousStatementChangedNoRows(db),
      ...access.guards,
    ]

    try {
      const batch = await db.batch(statements)

      if (batch.length !== statements.length || batch.some((item) => !item.success)) {
        return new SystemWorkItemError("unavailable")
      }
    } catch (cause) {
      const visited = new Set<Error>()

      for (let error = cause; error instanceof Error && !visited.has(error); error = error.cause) {
        visited.add(error)

        if (/FOREIGN KEY constraint failed/.test(error.message)) {
          return new SystemWorkItemError("referenced", cause)
        }

        if (/work_item_approved/.test(error.message)) {
          return new SystemWorkItemError("approved", cause)
        }
      }

      return this.failure(cause)
    }
  }

  /** 担当者か引き継ぎ先を新しく決める版は、その人のアカウントが保存する時にも有効なことを確かめる。 */
  private prepareRecipientAssertion(
    entity: SystemWorkItemEntity,
  ): ReadonlyArray<D1PreparedStatement> {
    const recipient = entity.action === "create" ? entity.assignee : entity.handover?.to

    if (recipient === undefined) {
      return []
    }

    return [
      toD1Statement(
        this.c.env.DB,
        abortUnless({
          database: this.c.var.database,
          condition: sql`EXISTS ${new ActiveAccountIdsSql().execute({ accountIds: [recipient.accountId] })}`,
          reason: "work_item_recipient_unavailable",
        }),
      ),
    ]
  }

  /** 監査に残す版。指示と受入基準は、全ての版で同じで長くなるので、依頼の行と版だけに残す。 */
  private toAuditRecord(entity: SystemWorkItemEntity) {
    return omitKeys(this.toSnapshot(entity), ["instructions", "acceptanceCriteria"])
  }

  private toSnapshot(entity: SystemWorkItemEntity): Snapshot {
    return {
      id: entity.id,
      revision: entity.revision,
      commandId: entity.commandId,
      requestDigest: entity.requestDigest,
      action: entity.action,
      title: entity.title,
      instructions: entity.instructions,
      acceptanceCriteria: entity.acceptanceCriteria,
      dueAt: entity.dueAt,
      previousRevisionId: entity.previousRevisionId,
      createdBy: entity.createdBy.toRecord(),
      createdAt: entity.createdAt,
      assignee: entity.assignee.toRecord(),
      accountable: entity.accountable.toRecord(),
      state: entity.state,
      result:
        entity.result === null
          ? null
          : {
              summary: entity.result.summary,
              evidence: entity.result.evidence.map((item) => ({
                attachmentId: item.attachmentId,
                sha256: item.sha256,
              })),
              id: entity.result.id,
              digest: entity.result.digest,
              submittedAt: entity.result.submittedAt,
              submittedBy: entity.result.submittedBy.toRecord(),
            },
      handover:
        entity.handover === null
          ? null
          : {
              id: entity.handover.id,
              to: entity.handover.to.toRecord(),
              requestedBy: entity.handover.requestedBy.toRecord(),
              requestedAt: entity.handover.requestedAt,
              reason: entity.handover.reason,
            },
      actor: entity.actor.toRecord(),
      authentication: {
        tokenVersion: entity.authentication.tokenVersion,
        credentialId: entity.authentication.credentialId,
        stepUpGrantId: entity.authentication.stepUpGrantId,
      },
      recovery: entity.recovery,
      reason: entity.reason,
      recordedAt: entity.recordedAt,
      auditEventId: entity.auditEventId,
    }
  }

  /** 保存した版を読み戻す。形か関係者のどれかが読めなければ、版の全体を読めないものとして返す。 */
  private toEntity(json: string): SystemWorkItemEntity | SystemWorkItemError {
    const row = snapshotSchema.parse(JSON.parse(json))

    const createdBy = SystemWorkActorValue.restore(row.createdBy)

    const assignee = SystemWorkActorValue.restore(row.assignee)

    const accountable = SystemWorkActorValue.restore(row.accountable)

    const actor = SystemWorkActorValue.restore(row.actor)

    const authentication = SystemWorkAuthenticationValue.restore(row.authentication)

    const result = row.result === null ? null : this.toResult(row.result)

    const handover = row.handover === null ? null : this.toHandover(row.handover)

    if (
      createdBy instanceof Error ||
      assignee instanceof Error ||
      accountable instanceof Error ||
      actor instanceof Error ||
      authentication instanceof Error ||
      result instanceof Error ||
      handover instanceof Error
    ) {
      return new SystemWorkItemError("invalid")
    }

    return SystemWorkItemEntity.restore({
      id: row.id,
      revision: row.revision,
      commandId: row.commandId,
      requestDigest: row.requestDigest,
      action: row.action,
      title: row.title,
      instructions: row.instructions,
      acceptanceCriteria: row.acceptanceCriteria,
      dueAt: row.dueAt,
      previousRevisionId: row.previousRevisionId,
      createdBy,
      createdAt: row.createdAt,
      assignee,
      accountable,
      state: row.state,
      result,
      handover,
      actor,
      authentication,
      recovery: row.recovery,
      reason: row.reason,
      recordedAt: row.recordedAt,
      auditEventId: row.auditEventId,
    })
  }

  private toResult(
    row: NonNullable<Snapshot["result"]>,
  ): SystemWorkResultValue | SystemWorkItemError {
    const submittedBy = SystemWorkActorValue.restore(row.submittedBy)

    if (submittedBy instanceof Error) {
      return submittedBy
    }

    return SystemWorkResultValue.restore({
      summary: row.summary,
      evidence: row.evidence,
      id: row.id,
      digest: row.digest,
      submittedAt: row.submittedAt,
      submittedBy,
    })
  }

  private toHandover(
    row: NonNullable<Snapshot["handover"]>,
  ): SystemWorkHandoverValue | SystemWorkItemError {
    const to = SystemWorkActorValue.restore(row.to)

    if (to instanceof Error) {
      return to
    }

    const requestedBy = SystemWorkActorValue.restore(row.requestedBy)

    if (requestedBy instanceof Error) {
      return requestedBy
    }

    return SystemWorkHandoverValue.restore({
      id: row.id,
      to,
      requestedBy,
      requestedAt: row.requestedAt,
      reason: row.reason,
    })
  }

  private failure(cause: unknown): SystemWorkItemError {
    const visited = new Set<Error>()

    for (let error = cause; error instanceof Error && !visited.has(error); error = error.cause) {
      visited.add(error)

      if (error instanceof PayloadTooLargeError || /SQLITE_TOOBIG/.test(error.message)) {
        return new SystemWorkItemError("too_large", cause)
      }

      if (
        /UNIQUE constraint failed|work_item_(revision_conflict|read_changed|previous_unavailable)/.test(
          error.message,
        )
      ) {
        return new SystemWorkItemError("conflict", cause)
      }

      if (
        /work_item_(transition_invalid|recipient_unavailable|evidence_unavailable)/.test(
          error.message,
        )
      ) {
        return new SystemWorkItemError("invalid", cause)
      }
    }

    return new SystemWorkItemError("unavailable", cause)
  }
}
