import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/lib/access/system-feature-permission"

/** 個別の開示・保全条件とは別に、現在の発行元が指定操作の権限を持つことを検査する。 */
export class PreservedRecordAuthorizationAdapter {
  constructor(private readonly c: Context) {}
  async authorize(
    input: Readonly<{
      authentication: SystemReadAuthentication
      action: "read" | "export" | "preserve"
      at: Date
    }>,
  ) {
    const authorization = new AuthorizeSystemRead(this.c)

    const proof = await authorization.execute({
      authentication: input.authentication,
      at: input.at,
    })

    if (proof instanceof Error || proof === null) {
      return proof
    }

    const permissions = SystemFeaturePermission

    const required = {
      read: permissions.RECORD_READ,
      export: permissions.RECORD_EXPORT,
      preserve: permissions.RECORD_PRESERVE,
    }[input.action]

    return required && proof.permissionKeys.has(required.key) ? proof : null
  }
}
