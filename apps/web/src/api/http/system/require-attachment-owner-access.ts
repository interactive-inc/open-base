import type { Context as HonoContext } from "hono"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { SystemInvalidSessionError } from "@/api/http/system/errors"
import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"
import { withSystemAccess } from "@/api/http/system/with-system-access"

/**
 * 自分の添付を扱う人か機械を主体にした実行環境を返す。今も有効なことは、読み書きと同じバッチで確かめる。
 * 自分の添付には権限が要らないので、途中で権限が変わっても断らない。
 */
export function requireAttachmentOwnerAccess(context: HonoContext<SystemHonoEnv>): Context {
  const authentication = context.var.bearerReadAuthentication
  const now = context.var.now()

  if (authentication === undefined || authentication.accountId !== context.var.userId) {
    throw new SystemInvalidSessionError()
  }

  return withSystemAccess(context, {
    accountId: authentication.accountId,
    guards: [new AuthorizeSystemRead(context).prepareActive({ authentication, at: now })],
    authorization: {
      policy: "owner-unlinked",
      accountId: authentication.accountId,
      tokenVersion: authentication.tokenVersion,
      machineCredentialId: authentication.machineCredentialId ?? null,
    },
    now,
  })
}
