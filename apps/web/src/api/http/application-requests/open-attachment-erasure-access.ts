import type { Context } from "@open-base/core/lib/database/execution-context"
import { type ApplicationError, ForbiddenError, UnexpectedError } from "@open-base/core/lib/errors"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/permissions"
import { withSystemAccess } from "@/api/http/system/with-system-access"
import type { Variables } from "@/bindings"

/** 消去の申請と実行ができる人かを確かめ、同じ確かめを書き込みのバッチに並べる実行環境を返す。機械には開かない。 */
export async function openAttachmentErasureAccess(
  c: Context & { readonly var: Pick<Variables, "bearerReadAuthentication"> },
  at: Date,
): Promise<Context | ApplicationError> {
  const authentication = c.var.bearerReadAuthentication
  if (authentication === undefined || authentication.machineCredentialId !== null) {
    return new ForbiddenError("personal data erasure requires a person", "forbidden")
  }
  const proof = await new AuthorizeSystemRead(c).execute({ authentication, at })
  if (proof instanceof Error) {
    return new UnexpectedError("personal data erasure is unavailable", { cause: proof })
  }
  const required = [SystemFeaturePermission.PERSONAL_DATA_ERASE.key, "system:admin"]
  const guards =
    proof !== null && required.some((key) => proof.permissionKeys.has(key))
      ? proof.assertions(at)
      : null
  if (guards === null || guards instanceof Error) {
    return new ForbiddenError("personal data erasure is not permitted", "forbidden", {
      cause: guards,
    })
  }

  return withSystemAccess(c, {
    accountId: authentication.accountId,
    guards,
    authorization: { required_permission_keys: required, principal_kind: "human" },
    now: at,
  })
}
