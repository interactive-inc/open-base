import { auditAppFailure } from "@/lib/collection/http/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { prepareCollectionAccess } from "@/lib/collection/http/prepare-collection-access"
import { notifyException } from "@/lib/collection/notify-exception"
import { historyException } from "@open-base/core/app/collection/domain/definitions/history-exception.definition"
import { handleHistoryException } from "@open-base/core/app/collection/application/handle-history-exception"
import { HistoryExceptionRepository } from "@open-base/core/app/collection/infrastructure/repositories/history-exception.repository"

const factory = createFactory<HonoEnv>()
// @authorization permission - 再認証した管理者の発行と指定本人による一度限りの履歴閲覧を分ける
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  requireSystemStepUp,
  zValidator("json", historyException),
  async (c) => {
    const command = c.req.valid("json")
    const access = await prepareCollectionAccess(c, "collection:read", {
      ...command,
      action: "exception." + command.action,
    })
    const result = await handleHistoryException(
      command,
      access,
      new HistoryExceptionRepository(access),
      async (message) => {
        try {
          await notifyException(c.env, message)
        } catch {
          throw new HTTPException(503)
        }
      },
    )
    if (result === "forbidden") throw new HTTPException(403)
    return c.json(result)
  },
)
