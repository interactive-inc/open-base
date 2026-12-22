import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type ApplicationError, ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import type { RoutineAccess } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"

type Props = Readonly<{
  permission: "routine:manage" | "routine:read" | "routine:record"
  authentication: SystemReadAuthentication
  requestId: string
}>

export class AuthorizeRoutine {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<RoutineAccess | ApplicationError> {
    const authentication = props.authentication
    const permission = props.permission
    const machine = authentication.machineCredentialId !== null
    if (permission === "routine:manage" && machine) return new ForbiddenError("routine_forbidden")
    const now = this.c.var.now()
    const authorization = new AuthorizeSystemRead(this.c)
    const proof = await authorization.execute({ authentication, at: now })
    if (proof instanceof Error)
      return new UnavailableError("routine_authorization_unavailable", undefined, { cause: proof })
    if (!proof?.permissionKeys.has(permission)) return new ForbiddenError("routine_forbidden")
    const guards = proof.assertions(now)
    if (guards instanceof Error)
      return new ForbiddenError("routine_forbidden", undefined, { cause: guards })
    const audit = new OpenAuditWriter(this.c)
    return {
      now,
      accountId: authentication.accountId,
      machine,
      guards,
      audit: (
        targetType: string,
        targetId: string,
        revision: number,
        action = "work_execution.recorded",
        details: Readonly<Record<string, unknown>> = {},
      ) => {
        const event = createAuditEvent(this.c.var.uuid(), {
          actorAccountId: authentication.accountId,
          action,
          targetType,
          targetId,
          outcome: "succeeded",
          reasonCode: null,
          authorizationJson: JSON.stringify({ permission }),
          beforeJson: null,
          afterJson: null,
          metadataJson: JSON.stringify({
            ...details,
            revision,
            request_id: props.requestId,
          }),
          occurredAt: now,
        })
        if (event instanceof Error)
          throw new UnavailableError("routine_audit_unavailable", "routine_audit_unavailable", {
            cause: event,
          })
        return audit.prepareAppend(event)
      },
    }
  }
}
