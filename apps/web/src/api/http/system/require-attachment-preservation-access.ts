import type { Context as HonoContext } from "hono"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AuthorizeAdministratorOperation } from "@open-base/core/access/authorization/interface/queries/authorize-administrator-operation"
import { SystemAttachmentPreservationHttpError } from "@/api/http/system/errors"
import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"
import { toAttachmentPreservationHttpFailure } from "@/api/http/system/to-attachment-preservation-http-failure"
import { withSystemAccess } from "@/api/http/system/with-system-access"

/** 人の現在の管理の権限を確かめ、保全を読み書きする実行環境を返す。書き込みでは、再認証も同じバッチで確かめる。 */
export async function requireAttachmentPreservationAccess(
  context: HonoContext<SystemHonoEnv>,
  props: Readonly<{ now: Date; stepUpToken: string | null }>,
): Promise<Context> {
  const guards = await new AuthorizeAdministratorOperation(context).execute({
    accountId: context.var.userId,
    tokenVersion: context.var.accountTokenVersion,
    authentication: context.var.bearerReadAuthentication,
    sessionFamilyId: context.var.accountSessionFamilyId ?? null,
    now: props.now,
    stepUpToken: props.stepUpToken,
  })

  if (guards instanceof Error || guards === "forbidden") {
    throw new SystemAttachmentPreservationHttpError(toAttachmentPreservationHttpFailure(guards))
  }

  return withSystemAccess(context, {
    accountId: context.var.userId,
    guards,
    authorization: {
      required_permission_keys: ["system:admin"],
      principal_kind: "human",
      step_up: true,
    },
    now: props.now,
  })
}
