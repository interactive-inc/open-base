import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/audit-event"
import type { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { disclosurePolicyFields } from "@open-base/core/system/record/lib/preserved-record-disclosure-policy-fields"

/** 公開済みの開示設定の版と監査を、表へ直接挿入する文を返す。 */
export function prepareDisclosurePolicyRows(
  c: Context,
  policy: PreservedRecordDisclosurePolicyEntity,
  audit: SystemAuditEventProps,
): ReadonlyArray<D1PreparedStatement> {
  const value = disclosurePolicyFields(policy)
  return [
    ...new SystemAuditWriter(c).prepareAppend(audit),
    c.env.DB.prepare(
      `INSERT INTO system_record_disclosure_policies
        (revision_id, id, revision, record_id, audit_event_id, snapshot_json) VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      value.id,
      value.revision,
      value.recordId,
      value.auditEventId,
      JSON.stringify(value),
    ),
  ]
}
