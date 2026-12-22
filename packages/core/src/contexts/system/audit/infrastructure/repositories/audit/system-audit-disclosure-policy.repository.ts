import { auditDisclosurePolicyFields } from "@open-base/core/system/audit/lib/events/system-audit-disclosure-policy-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemAuditDisclosurePolicyEntity } from "@open-base/core/system/audit/domain/entities/system-audit-disclosure-policy.entity"
import { SystemAuditDisclosureError } from "@open-base/core/system/audit/domain/errors"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>

/** 版と監査を同時に追記し、再送でも現在の管理資格を検査する。 */
export class SystemAuditDisclosurePolicyRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      findCommand: this.findCommand.bind(this, options),
      findCurrent: this.findCurrent.bind(this, options),
      append: this.append.bind(this, options),
    })
  }

  async findCommand(options: OperationOptions, commandId: string) {
    return this.read(
      options,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT audit.after_json AS snapshot_json
      FROM system_audit_disclosure_policy_revisions policy JOIN system_audit_events audit ON audit.event_id = policy.audit_event_id
      WHERE policy.command_id = ${commandId}`,
      ),
    )
  }

  async findCurrent(options: OperationOptions, scope: string) {
    return this.read(
      options,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT audit.after_json AS snapshot_json
      FROM system_audit_disclosure_policy_revisions policy JOIN system_audit_events audit ON audit.event_id = policy.audit_event_id
      WHERE policy.scope = ${scope} ORDER BY policy.revision DESC LIMIT 1`,
      ),
    )
  }

  private async read(
    options: OperationOptions,
    statement: D1PreparedStatement,
  ): Promise<SystemAuditDisclosurePolicyEntity | null | Error> {
    try {
      const batch = await this.c.env.DB.batch<{ snapshot_json: string }>([
        ...options.assertions,
        statement,
      ])

      if (
        batch.length !== options.assertions.length + 1 ||
        batch.some((result) => !result.success)
      ) {
        return new SystemAuditDisclosureError("unavailable")
      }

      const row = batch.at(-1)?.results.at(0)

      if (row === undefined) {
        return null
      }

      const entity = SystemAuditDisclosurePolicyEntity.create(JSON.parse(row.snapshot_json))

      return entity instanceof Error
        ? new SystemAuditDisclosureError("unavailable", entity)
        : entity
    } catch (cause) {
      return new SystemAuditDisclosureError("unavailable", cause)
    }
  }

  async append(
    options: OperationOptions,
    entity: SystemAuditDisclosurePolicyEntity,
    before: SystemAuditDisclosurePolicyEntity | null,
  ): Promise<void | SystemAuditDisclosureError> {
    const audit = entity.audit(before)

    if (audit instanceof Error) {
      return new SystemAuditDisclosureError("invalid", audit)
    }

    const value = auditDisclosurePolicyFields(entity)

    try {
      const statements = [
        ...options.assertions,
        ...new SystemAuditEventRepository(this.c).prepareAppend(audit),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_audit_disclosure_policy_revisions
        (id, scope, revision, command_id, enabled, allowed_fields_json, allowed_target_types_json, allowed_purposes_json, expires_at, reason, actor_account_id, recorded_at, audit_event_id)
        VALUES (${this.c.var.uuid()}, ${value.scope}, ${value.revision}, ${value.commandId}, ${value.enabled ? 1 : 0}, ${JSON.stringify(value.allowedFields)}, ${value.allowedTargetTypes === null ? null : JSON.stringify(value.allowedTargetTypes)}, ${value.allowedPurposes === null ? null : JSON.stringify(value.allowedPurposes)}, ${value.expiresAt === null ? null : Date.parse(value.expiresAt)}, ${value.reason}, ${value.actorAccountId}, ${Date.parse(value.recordedAt)}, ${value.auditEventId})`,
        ),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new SystemAuditDisclosureError("unavailable")
      }
    } catch (cause) {
      if (
        cause instanceof Error &&
        /UNIQUE constraint failed|audit_disclosure_revision_conflict|audit_disclosure_scope_unavailable/.test(
          cause.message,
        )
      ) {
        return new SystemAuditDisclosureError("conflict", cause)
      }

      return new SystemAuditDisclosureError("unavailable", cause)
    }
  }
}
