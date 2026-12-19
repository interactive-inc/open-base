import { auditAppFailure } from "@/lib/collection/http/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { prepareCollectionAccess } from "@/lib/collection/http/prepare-collection-access"
import { appCommand } from "@open-base/core/app/collection/domain/definitions/command.definition"
import { AppRepository } from "@open-base/core/app/collection/infrastructure/repositories/app.repository"
import { ChangeApp } from "@open-base/core/app/collection/application/change-app"

const factory = createFactory<HonoEnv>()
// @authorization permission - 設計、公開、記録の資格と会社の在籍を検証し、本人の操作範囲を適用する
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  zValidator("json", appCommand),
  async (c) => {
    const command = c.req.valid("json")
    const access = await prepareCollectionAccess(
      c,
      command.action === "draft"
        ? "collection:design"
        : command.action === "publish"
          ? "collection:publish"
          : "collection:write",
      command,
    )
    if (command.action === "publish" && command.migration?.confirmAccessChange)
      await access.requireIntent({
        version: command.version,
        expectedPublishedVersion: command.expectedPublishedVersion,
        commandId: command.commandId,
        reason: command.reason,
      })
    const result = await new ChangeApp({
      ...access,
      repository: new AppRepository(access),
    }).execute(command)
    if (typeof result === "string")
      throw new HTTPException(result === "forbidden" ? 403 : result === "invalid" ? 422 : 409, {
        message: result,
      })
    return c.json(result)
  },
)
