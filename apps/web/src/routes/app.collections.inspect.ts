import { auditAppFailure } from "@/lib/collection/http/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { prepareCollectionAccess } from "@/lib/collection/http/prepare-collection-access"
import { inspectApp } from "@open-base/core/app/collection/domain/definitions/inspect.definition"
import { inspectApplication } from "@open-base/core/app/collection/interface/queries/inspect-app"

const factory = createFactory<HonoEnv>()
// @authorization permission - 履歴は管理者、定義は設計・公開担当に限定し閲覧の監査を残す
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  zValidator("json", inspectApp),
  async (c) => {
    const query = c.req.valid("json")
    const access = await prepareCollectionAccess(c, "collection:read", {
      action: query.view,
      appId: query.view === "catalog" ? undefined : query.appId,
    })
    const result = await inspectApplication(
      {
        ...access,
        auditInspection: () =>
          access.auditRead(query.view === "catalog" ? "catalog" : query.appId, query.view, query),
      },
      query,
    )
    if (typeof result === "string") throw new HTTPException(result === "forbidden" ? 403 : 404)
    return c.json(result)
  },
)
