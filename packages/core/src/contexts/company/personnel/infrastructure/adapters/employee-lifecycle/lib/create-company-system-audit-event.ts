import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { SystemRequestAudit } from "@open-base/core/system/identity/interface/ports/system-context"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

/** Company の重要操作を canonical System 監査イベントへ変換する。 */
export function createCompanySystemAuditEvent(
  eventId: string,
  input: {
    actorAccountId: string
    actorEmployeeId: EmployeeId
    action: string
    targetType: string
    targetId: string | null
    outcome: "succeeded" | "denied" | "failed"
    reasonCode: string | null
    authorization: unknown
    before: unknown
    after: unknown
    metadata: Readonly<Record<string, unknown>>
    occurredAt: Date
    requestAudit: SystemRequestAudit
  },
): SystemAuditEventProps | Error {
  const authorizationJson = StableSystemAuditJsonValue.create(input.authorization)
  if (authorizationJson instanceof Error) {
    return authorizationJson
  }

  const beforeJson = StableSystemAuditJsonValue.create(input.before)
  if (beforeJson instanceof Error) {
    return beforeJson
  }

  const afterJson = StableSystemAuditJsonValue.create(input.after)
  if (afterJson instanceof Error) {
    return afterJson
  }

  const metadataJson = StableSystemAuditJsonValue.create({
    ...input.metadata,
    actorEmployeeId: input.actorEmployeeId,
    requestId: input.requestAudit.requestId,
    clientName: input.requestAudit.clientName,
    clientIp: input.requestAudit.clientIp,
    externalRequestId: input.requestAudit.externalRequestId,
  })
  if (metadataJson instanceof Error) {
    return metadataJson
  }

  return createAuditEvent(eventId, {
    actorAccountId: input.actorAccountId,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    outcome: input.outcome,
    reasonCode: input.reasonCode,
    authorizationJson: authorizationJson?.toString() ?? null,
    beforeJson: beforeJson?.toString() ?? null,
    afterJson: afterJson?.toString() ?? null,
    metadataJson: metadataJson?.toString() ?? null,
    occurredAt: input.occurredAt,
  })
}
