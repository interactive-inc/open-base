import { sql } from "drizzle-orm"
import { taskRevisions, tasks } from "@open-base/core/database/schema/work/task/tasks"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import { SystemWorkItemEntity } from "@open-base/core/work/task/domain/entities/system-work-item.entity"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import type { SystemWorkAuthorization } from "@open-base/core/work/task/infrastructure/adapters/work/system-work-authorization.adapter"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"

type Context = SystemD1Context & Readonly<{ authorization: SystemWorkAuthorization }>
type Row = Readonly<{ snapshot_json: string; access_command: string }>
const latest = sql`current.revision=(SELECT max(revision) FROM ${taskRevisions} WHERE work_item_id=current.work_item_id)`

/** 依頼・成果・証拠・監査を同じtransactionで追記し、現在の参加者だけに履歴を開示する。 */
export class SystemWorkItemRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 管理者、責任者、担当者、引継ぎ先だけが現在の依頼を読める。 */
  private visible() {
    const admin = this.c.authorization.isAdmin ? 1 : 0
    const { accountId, principalId } = this.c.authorization.actor
    return sql`(${admin}=1 OR (current.accountable_account_id=${accountId} AND current.accountable_principal_id=${principalId})
  OR (current.assignee_account_id=${accountId} AND current.assignee_principal_id=${principalId})
  OR (json_extract(current.snapshot_json,'$.handover.to.accountId')=${accountId} AND json_extract(current.snapshot_json,'$.handover.to.principalId')=${principalId}))`
  }

  prepareReadAssertion(commandId: string): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
      SELECT 1 FROM ${taskRevisions} current WHERE ${latest} AND ${this.visible()} AND current.command_id=${commandId})
      THEN 1 ELSE json_extract('{}','work_item_read_changed') END AS ok`,
    )
  }

  async findCurrent(id: string) {
    const records = await this.read(
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.snapshot_json,current.command_id AS access_command
      FROM ${taskRevisions} current WHERE ${latest} AND ${this.visible()} AND current.work_item_id=${id}`,
      ),
    )
    return records instanceof Error ? records : (records.at(0) ?? null)
  }

  async findCommand(commandId: string) {
    const records = await this.read(
      toD1Statement(
        this.c.env.DB,
        sql`SELECT previous.snapshot_json,current.command_id AS access_command
      FROM ${taskRevisions} current JOIN ${taskRevisions} previous ON previous.work_item_id=current.work_item_id
      WHERE ${latest} AND ${this.visible()} AND previous.command_id=${commandId}`,
      ),
    )
    return records instanceof Error ? records : (records.at(0) ?? null)
  }

  async list(input: Readonly<{ after: string | null; limit: number }>) {
    return this.read(
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.snapshot_json,current.command_id AS access_command
      FROM ${taskRevisions} current WHERE ${latest} AND ${this.visible()}
      ${input.after === null ? sql`` : sql`AND current.work_item_id>${input.after}`}
      ORDER BY current.work_item_id LIMIT ${input.limit}`,
      ),
    )
  }

  async history(input: Readonly<{ id: string; after: number; limit: number }>) {
    return this.read(
      toD1Statement(
        this.c.env.DB,
        sql`SELECT previous.snapshot_json,current.command_id AS access_command
      FROM ${taskRevisions} current JOIN ${taskRevisions} previous ON previous.work_item_id=current.work_item_id
      WHERE ${latest} AND ${this.visible()} AND current.work_item_id=${input.id} AND previous.revision>${input.after}
      ORDER BY previous.revision LIMIT ${input.limit}`,
      ),
    )
  }

  private async read(
    statement: D1PreparedStatement,
  ): Promise<ReadonlyArray<SystemWorkItemEntity> | SystemWorkItemError> {
    const assertions = this.c.authorization.assertions()
    if (assertions instanceof Error) return assertions
    try {
      const batch = await this.c.env.DB.batch<Row>([...assertions, statement, ...assertions])
      if (batch.length !== assertions.length * 2 + 1 || batch.some((item) => !item.success))
        return new SystemWorkItemError("unavailable")
      const rows = batch.at(assertions.length)?.results
      if (rows === undefined) return new SystemWorkItemError("unavailable")
      const entities: SystemWorkItemEntity[] = []
      for (const row of rows) {
        const entity = SystemWorkItemEntity.restore(JSON.parse(row.snapshot_json))
        if (entity instanceof Error || !(await entity.verifyResult()))
          return new SystemWorkItemError("unavailable")
        entities.push(entity)
      }
      const finalAssertions = this.c.authorization.assertions()
      if (finalAssertions instanceof Error) return finalAssertions
      const guards = rows.map((row) => this.prepareReadAssertion(row.access_command))
      const verified = await this.c.env.DB.batch([...finalAssertions, ...guards])
      if (
        verified.length !== finalAssertions.length + guards.length ||
        verified.some((item) => !item.success)
      )
        return new SystemWorkItemError("unavailable")
      return entities
    } catch (cause) {
      return this.failure(cause)
    }
  }

  async append(
    entity: SystemWorkItemEntity,
    before: SystemWorkItemEntity | null,
  ): Promise<void | SystemWorkItemError> {
    const value = entity.snapshot
    const audit = entity.audit(before)
    if (audit instanceof Error || !(await entity.verifyResult()))
      return new SystemWorkItemError("invalid", audit)
    const assertions = this.c.authorization.assertions()
    if (assertions instanceof Error) return assertions
    if (
      value.actor.accountId !== this.c.authorization.actor.accountId ||
      value.actor.principalId !== this.c.authorization.actor.principalId ||
      JSON.stringify(value.authentication) !== JSON.stringify(this.c.authorization.authentication)
    )
      return new SystemWorkItemError("forbidden")
    try {
      const statements: D1PreparedStatement[] = [
        ...assertions,
        ...openAuditWriter(this.c).prepareAppend(audit),
      ]
      if (before === null)
        statements.push(
          toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO ${tasks}
        (id,title,instructions,acceptance_criteria,created_by_account_id,created_by_principal_id,created_at,due_at,previous_revision_id)
        VALUES (${value.id},${value.title},${value.instructions},${value.acceptanceCriteria},${value.createdBy.accountId},${value.createdBy.principalId},${Date.parse(value.createdAt)},${value.dueAt === null ? null : Date.parse(value.dueAt)},${value.previousRevisionId})`,
          ),
          abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
        )
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${taskRevisions}
        (id,work_item_id,revision,command_id,action,state,actor_account_id,actor_principal_id,accountable_account_id,accountable_principal_id,
          assignee_account_id,assignee_principal_id,recorded_at,snapshot_json,audit_event_id)
        VALUES (${crypto.randomUUID()},${value.id},${value.revision},${value.commandId},${value.action},${value.state},${value.actor.accountId},${value.actor.principalId},${value.accountable.accountId},${value.accountable.principalId},${value.assignee.accountId},${value.assignee.principalId},${Date.parse(value.recordedAt)},${JSON.stringify(value)},${value.auditEventId})`,
        ),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
        ...assertions,
      )
      const batch = await this.c.env.DB.batch(statements)
      if (batch.length !== statements.length || batch.some((item) => !item.success))
        return new SystemWorkItemError("unavailable")
    } catch (cause) {
      return this.failure(cause)
    }
  }

  private failure(cause: unknown): SystemWorkItemError {
    const visited = new Set<Error>()
    for (let error = cause; error instanceof Error && !visited.has(error); error = error.cause) {
      visited.add(error)
      if (
        /work_item_(authorization_changed|actor_unavailable|permission_denied)/.test(error.message)
      )
        return new SystemWorkItemError("forbidden", cause)
      if (
        /UNIQUE constraint failed|work_item_(revision_conflict|read_changed|previous_unavailable)/.test(
          error.message,
        )
      )
        return new SystemWorkItemError("conflict", cause)
      if (
        /work_item_(transition_invalid|recipient_unavailable|evidence_unavailable)/.test(
          error.message,
        )
      )
        return new SystemWorkItemError("invalid", cause)
    }
    return new SystemWorkItemError("unavailable", cause)
  }
}
