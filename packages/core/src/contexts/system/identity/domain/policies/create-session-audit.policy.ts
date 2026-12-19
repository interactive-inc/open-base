import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import { InvalidSystemAuditEventError } from "@open-base/core/system/audit/domain/errors"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SessionId } from "@open-base/core/system/identity/domain/schemas/auth/session-id.schema"
import type { SystemSessionAuditContext } from "@open-base/core/system/audit/domain/definitions/audit/system-session-audit-context.definition"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"

export function createSessionAudit(
  props: Readonly<{
    actorAccountId: AccountId | null
    action:
      | typeof SYSTEM_AUDIT_ACTIONS.authSessionCreate
      | typeof SYSTEM_AUDIT_ACTIONS.authSessionRevoke
      | typeof SYSTEM_AUDIT_ACTIONS.authSessionRotate
    targetId: SessionId | null
    outcome: "succeeded" | "denied"
    reasonCode: "refresh_token_reused" | "session_invalid" | "session_lifetime_exceeded" | null
    occurredAt: Date
    context: SystemSessionAuditContext
  }>,
): SystemAuditEventProps<AccountId> | InvalidSystemAuditEventError {
  return createAuditEvent({
    actorAccountId: props.actorAccountId,
    action: props.action,
    targetType: "session",
    targetId: props.targetId,
    outcome: props.outcome,
    reasonCode: props.reasonCode,
    authorizationJson: props.context.authorizationJson,
    beforeJson: null,
    afterJson: null,
    metadataJson: props.context.metadataJson,
    occurredAt: props.occurredAt,
  })
}
