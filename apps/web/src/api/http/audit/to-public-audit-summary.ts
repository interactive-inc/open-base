import type { AuditEventSummaryValue } from "@open-base/core/company/audit/domain/values/audit-event-summary.value"
import { toAuditIsoString } from "@/api/http/audit/to-audit-iso-string"
import { zEmployeeId } from "@/api/http/company/employee-id.schema"
import { z } from "zod"

/** 監査イベント一覧の公開投影。 */
const zAppAuditEventSummary = z.strictObject({
  event_id: z.string(),
  request_id: z.string(),
  actor_account_id: z.string().min(1).max(255).nullable(),
  actor_employee_id: zEmployeeId.nullable(),
  action: z.string(),
  target_type: z.string().nullable(),
  target_id: z.string().nullable(),
  outcome: z.enum(["succeeded", "denied", "failed"]),
  reason_code: z.string().nullable(),
  client_name: z.enum(["web", "cli", "api", "system"]),
  created_at: z.string(),
})

/** Projects the shared public summary fields, converting the timestamp to UTC. */
export function toPublicAuditSummary(item: AuditEventSummaryValue) {
  return zAppAuditEventSummary.parse({
    event_id: item.eventId,
    request_id: item.requestId,
    actor_account_id: item.actorAccountId,
    actor_employee_id: item.actorEmployeeId,
    action: item.action,
    target_type: item.targetType,
    target_id: item.targetId,
    outcome: item.outcome,
    reason_code: item.reasonCode,
    client_name: item.clientName,
    created_at: toAuditIsoString(item.createdAt),
  })
}
