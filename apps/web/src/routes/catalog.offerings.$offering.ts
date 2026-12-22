import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsOfferingReferencedByInventory } from "@open-base/core/commerce/inventory/interface/queries/is-offering-referenced-by-inventory"
import { IsOfferingReferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/is-offering-referenced-by-quotations"
import { IsOfferingReferencedByOrders } from "@open-base/core/commerce/order/interface/queries/is-offering-referenced-by-orders"
import { IsOfferingReferencedByProjects } from "@open-base/core/work/project/interface/queries/is-offering-referenced-by-projects"
import { DeleteOffering } from "@open-base/core/catalog/offering/application/delete-offering"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"

const params = z.strictObject({ offering: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と商品・サービス台帳の変更権限を検査し、商品・サービスを読んだ最新の版で全ての版ごと消す。在庫の品目、見積、受注、案件のどれかの版が指していれば断る
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("offering:write")
    const context = withRevisionAccess(c, actor)
    const { offering: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const offeringRepository = new OfferingRepository(context)
    const deleteOffering = new DeleteOffering(context, {
      offeringRepository,
    })
    const references = await Promise.all([
      new IsOfferingReferencedByInventory(context).execute({ offeringId: id }),
      new IsOfferingReferencedByQuotations(context).execute({ offeringId: id }),
      new IsOfferingReferencedByOrders(context).execute({ offeringId: id }),
      new IsOfferingReferencedByProjects(context).execute({ offeringId: id }),
    ])
    const result = await deleteOffering.execute({
      id,
      expected_revision,
      isReferenced: references.includes(true),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
