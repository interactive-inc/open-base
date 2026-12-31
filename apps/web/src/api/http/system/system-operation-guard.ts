import type { IamRoleEntity } from "@open-base/core/system/authorization/domain/entities/iam-role.entity"
import type { Context } from "hono"
import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"
import { requestControls } from "@/lib/request-controls"
import { SystemForbiddenError, SystemIAMUnavailableError } from "@/api/http/system/errors"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { AuthorizationRecheckFailureValue } from "@open-base/core/system/authorization/domain/values/authorization-recheck-failure.value"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"

type Permission = "iam:write" | "iam:read" | "integration:write" | "integration:read"

/** 認証した本人と操作を結び、結果の開示直前と、保存するバッチの両端で資格を確かめる。 */
export class SystemOperationGuard {
  constructor(private readonly c: Context<SystemHonoEnv>) {
    Object.freeze(this)
  }

  private current() {
    const authentication = this.c.var.bearerReadAuthentication

    if (
      !authentication ||
      authentication.accountId !== this.c.var.userId ||
      authentication.tokenVersion !== this.c.var.accountTokenVersion
    ) {
      throw new SystemForbiddenError()
    }

    return { authentication, at: this.c.var.now() }
  }

  recipient() {
    const current = this.current()

    return {
      accountId: current.authentication.accountId,
      statement: new AuthorizeSystemRead(this.c).activeGuard(current),
    }
  }

  private async stepUp() {
    const token = this.c.req.header("x-system-step-up")

    if (token === undefined || !requestControls.has(this.c, "step_up")) {
      throw new SystemForbiddenError()
    }

    const hash = await new SystemSecretValue({ value: token }).hash()

    if (hash instanceof Error) {
      throw new SystemIAMUnavailableError()
    }

    return hash
  }

  async prepare(permission: Permission, options: Readonly<{ connectorId?: string }> = {}) {
    return new AuthorizeSystemRead(this.c).prepareManagement({
      ...this.current(),
      permission,
      ...options,
      stepUpHash:
        permission === "iam:write" || permission === "integration:write"
          ? await this.stepUp()
          : undefined,
    })
  }

  async roleChange(role: IamRoleEntity) {
    const proof = new AuthorizeSystemRead(this.c)
    const current = { ...this.current(), stepUpHash: await this.stepUp() }
    const after = await proof.prepareRoleChange({ ...current, role })

    if (after instanceof Error) {
      throw new SystemIAMUnavailableError()
    }

    if (after === null) {
      throw new SystemForbiddenError()
    }

    return { before: proof.prepareManagement({ ...current, permission: "iam:write" }), after }
  }

  async check(permission: Permission | null, result?: unknown) {
    if (
      result instanceof Error &&
      new AuthorizationRecheckFailureValue({ cause: result }).rejects("read")
    ) {
      throw new SystemForbiddenError()
    }

    const guard =
      permission === null
        ? new AuthorizeSystemRead(this.c).prepareActive(this.current())
        : await this.prepare(permission)

    try {
      const results = await this.c.env.DB.batch([guard])

      if (!results[0]?.success) {
        throw new SystemIAMUnavailableError()
      }
    } catch (cause) {
      if (new AuthorizationRecheckFailureValue({ cause }).rejects("read")) {
        throw new SystemForbiddenError()
      }

      throw new SystemIAMUnavailableError()
    }
  }
}
