import { auditAppFailure } from "@/lib/collection/http/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { collectionAuthorization } from "@/lib/collection/http/collection-authorization"
import { appInputSchema } from "@open-base/core/app/collection/interface/app-input"
import { AppRepository } from "@open-base/core/app/collection/infrastructure/repositories/app.repository"
import { ChangeApp } from "@open-base/core/app/collection/application/change-app"

// @authorization permission - 設計、公開、記録の資格と会社の在籍を検証し、本人の操作範囲を適用する
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  zValidator("json", appInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const access = await collectionAuthorization(c, {
      permission:
        command.action === "draft"
          ? "collection:design"
          : command.action === "publish"
            ? "collection:publish"
            : "collection:write",
      target: command,
    })
    if (command.action === "publish" && command.migration?.confirmAccessChange)
      await access.requireIntent({
        version: command.version,
        expectedPublishedVersion: command.expectedPublishedVersion,
        commandId: command.commandId,
        reason: command.reason,
      })
    const appRepository = new AppRepository(c)
    const changeApp = new ChangeApp(c, {
      access,
      now: access.now,
      appRepository,
    })
    const result = await changeApp.execute(command)
    if (typeof result === "string")
      throw new HTTPException(result === "forbidden" ? 403 : result === "invalid" ? 422 : 409, {
        message: result,
      })
    return c.json(result)
  },
)
