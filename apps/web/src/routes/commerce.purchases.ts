import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { requestControls } from "@/lib/http/request-controls"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { PurchaseReferences } from "@/api/http/commerce/purchase-references"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { purchaseInputSchema } from "@open-base/core/commerce/purchase/interface/purchase-input"
import { RecordPurchase } from "@open-base/core/commerce/purchase/application/record-purchase"
import { PurchaseRepository } from "@open-base/core/commerce/purchase/infrastructure/repositories/purchase.repository"

// @authorization permission - 在籍と購買台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema
      .safeExtend({ due_by: z.iso.date().optional() })
      .refine((query) => !query.history || query.due_by === undefined),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("purchase:read")
    const context = withRevisionAccess(c, actor)
    const repository = new PurchaseRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と購買台帳の変更権限を検査し、発注はSystemの承認、取引先と契約は同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", purchaseInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await c.var.requireEmployedActor("purchase:write", "purchase:read")
    const references = new PurchaseReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const repository = new PurchaseRepository(context)
    const approval = new VerifyApprovedSubmission(context)
    const recordPurchase = new RecordPurchase(context, {
      purchaseRepository: repository,
      accountId: actor.accountId,
      at: actor.now,
      procedure: c.env.PURCHASE_REQUEST_PROCEDURE,
      approval,
      references: references.requireSupplierAndContract,
      onApproved: () => requestControls.mark(c, "approval"),
    })
    const result = await recordPurchase.execute({
      ...command,
      key: key.data,
    })
    if (result instanceof ApplicationError) throw toHttpException(result)
    return c.json(result)
  },
)
