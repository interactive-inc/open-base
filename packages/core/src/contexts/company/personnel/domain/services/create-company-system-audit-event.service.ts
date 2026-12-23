import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import type { SystemRequestAudit } from "@open-base/core/system/identity/domain/values/system-request-audit.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

type Props = Readonly<{
  eventId: string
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
}>

export class CreateCompanySystemAuditEventService {
  /** Companyの重要な操作を、Systemの監査の記録に変える。操作した従業員と要求の情報を、どの操作でも同じ項目に残す。 */
  create(props: Props): SystemAuditEventValue | Error {
    const authorizationJson = StableSystemAuditJsonValue.create(props.authorization)

    if (authorizationJson instanceof Error) {
      return authorizationJson
    }

    const beforeJson = StableSystemAuditJsonValue.create(props.before)

    if (beforeJson instanceof Error) {
      return beforeJson
    }

    const afterJson = StableSystemAuditJsonValue.create(props.after)

    if (afterJson instanceof Error) {
      return afterJson
    }

    const metadataJson = StableSystemAuditJsonValue.create({
      ...props.metadata,
      actorEmployeeId: props.actorEmployeeId,
      requestId: props.requestAudit.requestId,
      clientName: props.requestAudit.clientName,
      clientIp: props.requestAudit.clientIp,
      externalRequestId: props.requestAudit.externalRequestId,
    })

    if (metadataJson instanceof Error) {
      return metadataJson
    }

    return SystemAuditEventValue.create(props.eventId, {
      actorAccountId: props.actorAccountId,
      action: props.action,
      targetType: props.targetType,
      targetId: props.targetId,
      outcome: props.outcome,
      reasonCode: props.reasonCode,
      authorizationJson: authorizationJson?.toString() ?? null,
      beforeJson: beforeJson?.toString() ?? null,
      afterJson: afterJson?.toString() ?? null,
      metadataJson: metadataJson?.toString() ?? null,
      occurredAt: props.occurredAt,
    })
  }
}
