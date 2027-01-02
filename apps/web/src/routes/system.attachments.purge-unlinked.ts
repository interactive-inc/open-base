import { AttachmentObjectAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { PurgeUnlinkedAttachments } from "@open-base/core/attachment/attachment/application/purge-unlinked-attachments"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import {
  SystemAttachmentPurgeUnavailableError,
  SystemForbiddenError,
} from "@/api/http/system/errors"
import { AuthorizeSystemRead } from "@open-base/core/access/authorization/interface/queries/authorize-system-read"
import { ForbiddenError } from "@open-base/core/lib/errors"
import { withSystemAccess } from "@/api/http/system/with-system-access"
import { systemFactory } from "@/api/http/system/system-factory"

/**
 * 紐づかないまま期限を過ぎた添付を掃除する。既存のバッチ同様、実行は HTTP から起こす
 * （定期実行は運用側のスケジューラが叩く）。冪等なので複数回呼んでも安全。
 * 消せない添付があれば、残りを消した後に503で、消した数と残った添付を返す。
 */
// @authorization permission - 本体を物理削除するため system:admin に限定する
export const POST = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!context.var.permissions.has("system:admin")) {
    throw new SystemForbiddenError()
  }
  if (context.env.ATTACHMENTS === undefined) {
    throw new SystemAttachmentPurgeUnavailableError(
      new SystemAttachmentError(
        "unavailable",
        "attachment_storage_unconfigured",
        "添付機能が設定されていません",
      ),
    )
  }

  const now = context.var.now()
  const authentication = context.var.bearerReadAuthentication
  if (!authentication || authentication.accountId !== context.var.userId) {
    throw new SystemForbiddenError()
  }
  const authorizeRead = new AuthorizeSystemRead(context)
  const proof = await authorizeRead.execute({ authentication, at: now })
  if (proof instanceof Error) {
    throw new SystemAttachmentPurgeUnavailableError(proof)
  }
  if (!proof?.permissionKeys.has("system:admin")) {
    throw new SystemForbiddenError()
  }
  const guards = proof.assertions(now)
  if (guards instanceof Error) {
    throw new SystemAttachmentPurgeUnavailableError(guards)
  }
  const access = withSystemAccess(context, {
    accountId: authentication.accountId,
    guards,
    now,
    authorization: { required_permission_keys: ["system:admin"] },
  })
  const attachments = new AttachmentRepository(access)
  const purgeUnlinkedAttachments = new PurgeUnlinkedAttachments(access, {
    attachments,
    objects: new AttachmentObjectAdapter(context),
  })
  const result = await purgeUnlinkedAttachments.execute({
    storage: context.env,
    now,
    actor: "administrator",
  })

  if (result instanceof ForbiddenError) {
    throw new SystemForbiddenError()
  }
  if (result instanceof Error) {
    throw new SystemAttachmentPurgeUnavailableError(result)
  }

  return context.json({ purged_count: result.length }, 200)
})
