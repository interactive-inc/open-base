import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/system-audit-json-value.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"

export class CreateOidcAuditService {
  create(
    eventId: string,
    props: Readonly<{
      accountId: AccountId
      action:
        | typeof SYSTEM_AUDIT_ACTIONS.authOidcAuthorization
        | typeof SYSTEM_AUDIT_ACTIONS.authOidcTokenExchange
      outcome: "succeeded" | "denied"
      reasonCode: "user_denied" | null
      authorization: SystemAuditJsonValue
      metadata: SystemAuditJsonValue
      occurredAt: Date
    }>,
  ): SystemAuditEventProps<AccountId> | Error {
    const authorization = StableSystemAuditJsonValue.create(props.authorization)
    const metadata = StableSystemAuditJsonValue.create(props.metadata)

    if (authorization instanceof Error) {
      return authorization
    }

    if (metadata instanceof Error) {
      return metadata
    }

    return createAuditEvent(eventId, {
      actorAccountId: props.accountId,
      action: props.action,
      targetType: "identity",
      targetId: props.accountId,
      outcome: props.outcome,
      reasonCode: props.reasonCode,
      authorizationJson: authorization?.toString() ?? null,
      beforeJson: null,
      afterJson: null,
      metadataJson: metadata?.toString() ?? null,
      occurredAt: props.occurredAt,
    })
  }
}
