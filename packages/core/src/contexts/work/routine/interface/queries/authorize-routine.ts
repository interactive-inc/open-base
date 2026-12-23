import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type ApplicationError, ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"
import type { RoutineAccess } from "@open-base/core/work/routine/infrastructure/repositories/routine-access"

type Props = Readonly<{
  permission: "routine:manage" | "routine:read" | "routine:record"
  authentication: SystemReadAuthentication
}>

export class AuthorizeRoutine {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<RoutineAccess | ApplicationError> {
    const machine = props.authentication.machineCredentialId !== null

    if (props.permission === "routine:manage" && machine) {
      return new ForbiddenError("routine_forbidden")
    }

    const now = this.c.var.now()
    const authorization = new AuthorizeSystemRead(this.c)
    const proof = await authorization.execute({ authentication: props.authentication, at: now })

    if (proof instanceof Error) {
      return new UnavailableError("routine_authorization_unavailable", undefined, { cause: proof })
    }

    if (!proof?.permissionKeys.has(props.permission)) {
      return new ForbiddenError("routine_forbidden")
    }

    const guards = proof.assertions(now)

    if (guards instanceof Error) {
      return new ForbiddenError("routine_forbidden", undefined, { cause: guards })
    }

    return {
      now,
      accountId: props.authentication.accountId,
      machine,
      guards,
    }
  }
}
