import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsPriceListReferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/is-price-list-referenced-by-quotations"
import { DeletePriceList } from "@open-base/core/catalog/offering/application/delete-price-list"
import { PriceListRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/price-list.repository"

const params = z.strictObject({ priceList: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と商品・サービス台帳の変更権限を検査し、価格表を読んだ最新の版で全ての版ごと消す。見積か、商品のどれかの版の料金が指していれば断る
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("offering:write")
    const context = withRevisionAccess(c, actor)
    const priceListRepository = new PriceListRepository(context)
    const deletePriceList = new DeletePriceList(context, { priceListRepository })
    const id = c.req.valid("param").priceList
    const result = await deletePriceList.execute({
      id,
      ...c.req.valid("query"),
      isReferenced: await new IsPriceListReferencedByQuotations(context).execute({
        priceListId: id,
      }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
