import { measure } from "@/lib/http/telemetry"
import { requestChannel } from "@/lib/http/request-channel"
import { auditAppFailure } from "@/lib/collection/http/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { prepareCollectionAccess } from "@/lib/collection/http/prepare-collection-access"
import { appSearch } from "@open-base/core/app/collection/domain/definitions/search.definition"
import { searchRecords } from "@open-base/core/app/collection/interface/queries/search-records"

const factory = createFactory<HonoEnv>()
// @authorization permission - 公開中の定義と閲覧者の行・項目の権限を照合する
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  zValidator("json", appSearch),
  async (c) => {
    const query = c.req.valid("json")
    const access = await prepareCollectionAccess(c, "collection:read", {
      action: "search",
      appId: query.appId,
      collectionId: query.collectionId,
    })
    const result = await searchRecords(
      {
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
          if (c.env.APP_OPERATION_LOGS === "1" || c.env.OPERATION_LOGS === "1")
            console.log(
              JSON.stringify({
                event: "app_search_query",
                request_id: c.var.auditContext.requestId,
                rows_read: rowsRead,
                rows_written: rowsWritten,
                duration_ms: durationMs,
              }),
            )
        },
        auditSearch: (disclosure) =>
          access.auditRead(query.appId, "search", {
            collection: query.collectionId,
            disclosure,
            filters: query.filters.map(({ field, operator }) => ({ field, operator })),
            references: query.references?.map(({ field, display }) => ({ field, display })),
            occupancy: query.occupancy,
          }),
      },
      query,
    )
    if (typeof result === "string")
      throw new HTTPException(result === "forbidden" ? 403 : result === "invalid" ? 422 : 404)
    return c.json(result)
  },
)
