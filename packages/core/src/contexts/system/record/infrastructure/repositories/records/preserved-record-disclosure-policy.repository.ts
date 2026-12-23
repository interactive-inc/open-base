import { disclosurePolicyFields } from "@open-base/core/system/record/lib/preservation/preserved-record-disclosure-policy-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>

/** 保全記録の開示設定と監査を同時に保存し、最新の設定を取得する。 */
export class PreservedRecordDisclosurePolicyRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      preparePublish: this.preparePublish.bind(this, options),
      prepareDisclosureGuard: this.prepareDisclosureGuard.bind(this, options),
      findCurrent: this.findCurrent.bind(this, options),
    })
  }

  preparePublish(
    options: OperationOptions,
    entity: PreservedRecordDisclosurePolicyEntity,
    audit: SystemAuditEventProps,
  ): ReadonlyArray<D1PreparedStatement> {
    const value = disclosurePolicyFields(entity)

    return [
      ...options.assertions,
      ...new SystemAuditWriter(this.c).prepareAppend(audit),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_record_disclosure_policies
        (revision_id, id, revision, record_id, audit_event_id, snapshot_json) VALUES (${this.c.var.uuid()}, ${value.id}, ${value.revision}, ${value.recordId}, ${value.auditEventId}, ${JSON.stringify(value)})`,
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
    ]
  }

  prepareDisclosureGuard(
    options: OperationOptions,
    entity: PreservedRecordDisclosurePolicyEntity,
    request: unknown,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    if (!entity.permits(request)) {
      return new Error("record disclosure is not permitted")
    }

    return [
      ...options.assertions,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN EXISTS (
        SELECT 1 FROM system_record_disclosure_policies p
        WHERE p.id = ${entity.id} AND p.revision = ${entity.revision} AND p.snapshot_json = ${JSON.stringify(disclosurePolicyFields(entity))}
          AND NOT EXISTS (SELECT 1 FROM system_record_disclosure_policies newer WHERE newer.id = p.id AND newer.revision > p.revision)
      ) THEN 1 ELSE json_extract('', '$') END`,
      ),
    ]
  }

  async findCurrent(
    options: OperationOptions,
    id: string,
  ): Promise<PreservedRecordDisclosurePolicyEntity | null | Error> {
    try {
      const statements = [
        ...options.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM system_record_disclosure_policies WHERE id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
      ]

      const batch = await this.c.env.DB.batch<{ snapshot_json: string }>(statements)

      if (batch.length !== statements.length || batch.some((result) => !result.success)) {
        return new Error("record disclosure read failed")
      }

      const row = batch.at(-1)?.results.at(0)

      if (!row) {
        return null
      }

      const entity = PreservedRecordDisclosurePolicyEntity.create(JSON.parse(row.snapshot_json))

      return entity instanceof Error
        ? new Error("stored record disclosure is invalid", { cause: entity })
        : entity
    } catch (cause) {
      return new Error("record disclosure read failed", { cause })
    }
  }
}
