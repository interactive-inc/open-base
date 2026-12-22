import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { auditAppFailure } from "@/lib/collection/http/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { collectionAuthorization } from "@/lib/collection/http/collection-authorization"
import { notifyException } from "@/lib/collection/notify-exception"
import { historyFields } from "@open-base/core/app/collection/lib/history-fields"
import { RecordHistoryExceptionAction } from "@open-base/core/app/collection/application/record-history-exception-action"
import { HistoryExceptionRepository } from "@open-base/core/app/collection/infrastructure/repositories/history-exception.repository"

// @authorization permission - 再認証した管理者の発行と指定本人による一度限りの履歴閲覧を分ける
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  requireSystemStepUp,
  zValidator("json", historyFields.historyException),
  async (c) => {
    const command = c.req.valid("json")
    const access = await collectionAuthorization(c, {
      permission: "collection:read",
      target: {
        ...command,
        action: "exception." + command.action,
      },
    })
    const historyExceptionRepository = new HistoryExceptionRepository(c)
    const recordHistoryExceptionAction = new RecordHistoryExceptionAction(c, {
      historyExceptionRepository,
      notify: async (message) => {
        try {
          await notifyException(c.env, message)
        } catch {
          throw new HTTPException(503)
        }
      },
      access,
    })
    const result = await recordHistoryExceptionAction.execute(command)
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
