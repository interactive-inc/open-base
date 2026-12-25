import type { Context as HonoContext } from "hono"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import {
  SystemAttachmentUnavailableError,
  SystemInvalidSessionError,
} from "@/api/http/system/errors"
import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"
import { withSystemAccess } from "@/api/http/system/with-system-access"

/** 自分の添付を扱う人か機械が今も有効なことを確かめ、同じ確かめを読み書きのバッチに並べる実行環境を返す。 */
export async function requireAttachmentOwnerAccess(
  context: HonoContext<SystemHonoEnv>,
): Promise<Context> {
  const authentication = context.var.bearerReadAuthentication
  const now = context.var.now()

  if (authentication === undefined || authentication.accountId !== context.var.userId) {
    throw new SystemInvalidSessionError()
  }

  const proof = await new AuthorizeSystemRead(context).execute({ authentication, at: now })
  const guards = proof === null || proof instanceof Error ? proof : proof.assertions(now)

  if (guards === null) {
    throw new SystemInvalidSessionError()
  }

  if (guards instanceof Error) {
    throw new SystemAttachmentUnavailableError({ cause: guards })
  }

  return withSystemAccess(context, {
    accountId: authentication.accountId,
    guards,
    authorization: {
      policy: "owner-unlinked",
      accountId: authentication.accountId,
      tokenVersion: authentication.tokenVersion,
      machineCredentialId: authentication.machineCredentialId ?? null,
    },
    now,
  })
}
