import type { SessionRotationAuditEvents } from "@open-base/core/system/identity/domain/values/auth/session-rotation-audit-events.value"
import type { SessionRotationValue } from "@open-base/core/system/identity/domain/values/auth/session-rotation.value"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { InvalidSystemAuditEventError } from "@open-base/core/system/audit/domain/errors"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SessionId } from "@open-base/core/system/identity/lib/authentication/session-id"
import type { SystemSessionAuditContext } from "@open-base/core/system/audit/domain/values/audit/system-session-audit-context.value"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"

export class CreateSessionAuditService {
  create(
    eventId: string,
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
    return createAuditEvent(eventId, {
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

  rotation(
    uuid: () => string,
    rotation: SessionRotationValue,
    context: SystemSessionAuditContext,
  ): SessionRotationAuditEvents | Error {
    const occurredAt = rotation.previous.rotatedAt

    if (occurredAt === null) {
      return new Error("System Session rotation time is missing")
    }

    const rotated = this.create(uuid(), {
      actorAccountId: rotation.previous.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authSessionRotate,
      targetId: rotation.previous.id,
      outcome: "succeeded",
      reasonCode: null,
      occurredAt,
      context,
    })

    if (rotated instanceof Error) {
      return rotated
    }

    const reused = this.create(uuid(), {
      actorAccountId: rotation.previous.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authSessionRotate,
      targetId: rotation.previous.id,
      outcome: "denied",
      reasonCode: "refresh_token_reused",
      occurredAt,
      context,
    })

    if (reused instanceof Error) {
      return reused
    }

    const invalid = this.create(uuid(), {
      actorAccountId: rotation.previous.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authSessionRotate,
      targetId: rotation.previous.id,
      outcome: "denied",
      reasonCode: "session_invalid",
      occurredAt,
      context,
    })

    if (invalid instanceof Error) {
      return invalid
    }

    return Object.freeze({ rotated, reused, invalid })
  }
}
