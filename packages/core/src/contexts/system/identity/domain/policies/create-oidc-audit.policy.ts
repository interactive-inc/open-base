import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SystemAuditJsonValue } from "@open-base/core/system/audit/domain/definitions/audit/system-audit-json-value.definition"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"

export function createOidcAudit(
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
  if (authorization instanceof Error) return authorization
  if (metadata instanceof Error) return metadata

  return createAuditEvent({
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
