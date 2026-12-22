import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { measure } from "@/lib/http/telemetry"
import { requestChannel } from "@/lib/http/request-channel"
import { auditAppFailure } from "@/lib/collection/http/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { collectionAuthorization } from "@/lib/collection/http/collection-authorization"
import { appSearch } from "@open-base/core/app/collection/interface/queries/app-search"
import { SearchRecords } from "@open-base/core/app/collection/interface/queries/search-records"

// @authorization permission - 公開中の定義と閲覧者の行・項目の権限を照合する
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  zValidator("json", appSearch),
  async (c) => {
    const query = c.req.valid("json")
    const access = await collectionAuthorization(c, {
      permission: "collection:read",
      target: {
        action: "search",
        appId: query.appId,
        collectionId: query.collectionId,
      },
    })
    const searchRecords = new SearchRecords(c)
    const result = await searchRecords.execute({
      query,
      ...access,
      observeSearch: ({ rowsRead, rowsWritten, durationMs }) => {
        measure(
          c.env.OPERATION_METRICS,
          "query",
          "collection_search",
          requestChannel.getStore() ?? "api",
          "succeeded",
          durationMs,
          0,
          rowsRead,
          rowsWritten,
        )
        if (c.env.APP_OPERATION_LOGS === "1" || c.env.OPERATION_LOGS === "1") {
          console.log(
            JSON.stringify({
              event: "app_search_query",
              request_id: c.var.auditContext.requestId,
              rows_read: rowsRead,
              rows_written: rowsWritten,
              duration_ms: durationMs,
            }),
          )
        }
      },
      auditSearch: (disclosure) =>
        access.auditRead(query.appId, "search", {
          collection: query.collectionId,
          disclosure,
          filters: query.filters.map(({ field, operator }) => ({ field, operator })),
          references: query.references?.map(({ field, display }) => ({ field, display })),
          occupancy: query.occupancy,
        }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
