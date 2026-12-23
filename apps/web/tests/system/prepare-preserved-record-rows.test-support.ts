import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/audit-event"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { preservedRecordFields } from "@open-base/core/system/record/lib/preserved-record-fields"

/** 添付を紐付け、保全済みの記録と監査を表へ直接挿入する文を返す。保全と開示設定は先に並べる。 */
export function preparePreservedRecordRows(
  c: Context,
  record: PreservedRecordEntity,
  audit: SystemAuditEventProps,
): ReadonlyArray<D1PreparedStatement> {
  const value = preservedRecordFields(record)
  return [
    c.env.DB.prepare(
      "UPDATE system_attachments SET status = 'linked', linked_at = ? WHERE id = ?",
    ).bind(Date.parse(value.finalizedAt), value.attachmentId),
    ...new SystemAuditWriter(c).prepareAppend(audit),
    c.env.DB.prepare(
      `INSERT INTO system_preserved_records
        (id, attachment_id, preservation_id, disclosure_policy_id, disclosure_policy_revision, audit_event_id, snapshot_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      value.id,
      value.attachmentId,
      value.preservationId,
      value.disclosurePolicyId,
      value.disclosurePolicyRevision,
      value.auditEventId,
      JSON.stringify(value),
    ),
  ]
}
