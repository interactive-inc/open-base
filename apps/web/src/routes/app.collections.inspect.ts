import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { auditAppFailure } from "@/api/http/app/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { collectionAuthorization } from "@/api/http/app/collection-authorization"
import { inspectInputSchema } from "@/api/http/app/inspect-input"
import { InspectApplication } from "@open-base/core/collection/collection/interface/queries/inspect-app"

// @authorization permission - 履歴は管理者、定義は設計・公開担当に限定し閲覧の監査を残す
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  zValidator("json", inspectInputSchema),
  async (c) => {
    const query = c.req.valid("json")
    const access = await collectionAuthorization(c, {
      permission: "collection:read",
      target: {
        action: query.view,
        appId: query.view === "catalog" ? undefined : query.appId,
      },
    })
    const inspectApplication = new InspectApplication(c)
    const result = await inspectApplication.execute({
      query,
      ...access,
      auditInspection: () =>
        access.auditRead(query.view === "catalog" ? "catalog" : query.appId, query.view, query),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
