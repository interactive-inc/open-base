import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordQuotation } from "@open-base/core/commerce/quotation/application/record-quotation"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { CommerceQuotationReferences } from "@/api/http/commerce/quotation-references"
import { quotationInputSchema } from "@/api/http/commerce/quotation-input"
import { QuotationRepository } from "@open-base/core/commerce/quotation/infrastructure/repositories/quotation.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と見積台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("quotation:read", "opportunity:read")
    const context = withRevisionAccess(c, actor)
    const repository = new QuotationRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と見積台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", quotationInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "quotation:write",
      "quotation:read",
      "opportunity:read",
    )
    const references = new CommerceQuotationReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const repository = new QuotationRepository(context)
    const recordQuotation = new RecordQuotation(context, {
      quotationRepository: repository,
      references,
    })
    const result = await recordQuotation.execute({
      ...command,
      key: key.data,
      today: actor.now.toISOString().slice(0, 10),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
