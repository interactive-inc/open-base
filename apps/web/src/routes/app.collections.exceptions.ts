import { ReadPendingHistoryReviews } from "@open-base/core/collection/collection/interface/queries/read-pending-history-reviews"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { auditAppFailure } from "@/api/http/app/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { collectionAuthorization } from "@/api/http/app/collection-authorization"
import { AuditNoticeAdapter } from "@open-base/core/collection/collection/infrastructure/adapters/audit-notice.adapter"
import { historyExceptionInputSchema } from "@/api/http/app/history-exception-input"
import { RecordHistoryExceptionAction } from "@open-base/core/collection/collection/application/record-history-exception-action"
import { HistoryExceptionRepository } from "@open-base/core/collection/collection/infrastructure/repositories/history-exception.repository"

// @authorization permission - 再認証した管理者の発行、未確認の照会、取消、確認と指定本人による一度限りの履歴閲覧を分ける
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  requireSystemStepUp,
  zValidator("json", historyExceptionInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const access = await collectionAuthorization(c, {
      permission: "collection:read",
      target: {
        ...command,
        action: "exception." + command.action,
      },
    })
    if (command.action === "pending") {
      const readPendingHistoryReviews = new ReadPendingHistoryReviews(c)
      const pending = await readPendingHistoryReviews.execute({ ...command, access })
      if (pending instanceof ApplicationError) {
        throw toHttpException(pending)
      }
      return c.json(pending)
    }
    const historyExceptionRepository = new HistoryExceptionRepository(c)
    const recordHistoryExceptionAction = new RecordHistoryExceptionAction(c, {
      historyExceptionRepository,
      auditNoticeAdapter: new AuditNoticeAdapter(c),
    })
    const result = await recordHistoryExceptionAction.execute({
      ...command,
      access,
      noticeService: c.env.APP_AUDIT_NOTIFY,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
