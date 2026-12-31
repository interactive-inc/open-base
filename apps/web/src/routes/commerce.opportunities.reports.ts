import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { toHttpException } from "@/lib/to-http-exception"
import { OpportunityReportRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-report.repository"
import { opportunityReport } from "@/api/http/commerce/opportunity-report"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { z } from "zod"
import { HTTPException } from "hono/http-exception"

// @authorization permission - 商談を読める在籍者が自分の条件だけを読む
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:read")
    const query = c.req.valid("query")
    const repository = new OpportunityReportRepository(withRevisionAccess(c, actor))
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 商談を読める在籍者が自分の条件だけを書き換える。商談本体は変更しない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", opportunityReport),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:read")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const repository = new OpportunityReportRepository(withRevisionAccess(c, actor))
    const result = await repository.save(c.req.valid("json"), key.data)
    if (result instanceof Error) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
