import { AuthorizeOrderContract } from "@open-base/core/commerce/contract/interface/queries/authorize-order-contract"
import { isFeatureReadable } from "@/api/http/features/is-feature-readable"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsQuotationCurrent } from "@open-base/core/commerce/quotation/interface/queries/is-quotation-current"
import { ReadSubmittedQuotation } from "@open-base/core/commerce/quotation/interface/queries/read-submitted-quotation"
import { IsOrderAllocated } from "@open-base/core/work/project/interface/queries/is-order-allocated"
import { orderInputSchema } from "@/api/http/commerce/order-input"
import { parseOrderApprovalWaiver } from "@/api/http/commerce/parse-order-approval-waiver"
import { RecordOrder } from "@open-base/core/commerce/order/application/record-order"
import { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と受注台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema.safeExtend({ contract_id: z.uuid().lowercase().optional() }),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "order:read",
      "quotation:read",
      "opportunity:read",
    )
    const context = withRevisionAccess(c, actor)
    const repository = new OrderRepository(context)
    const query = c.req.valid("query")
    if (query.contract_id) {
      requireReadableFeature(c, actor, { key: "contract", message: "contract_reference_forbidden" })
    }
    const data = await repository.list(query)
    return c.json({
      data: isFeatureReadable(c, actor, "contract")
        ? data
        : data.map(({ contract: _contract, ...record }) => record),
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と受注台帳の変更権限を検査し、受注の確定はSystemの承認か、承認を省くという導入先の決まりに合う見積を求める
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", orderInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "order:write",
      "order:read",
      "quotation:read",
      "opportunity:read",
    )
    if (command.status === "confirmed") {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "customer_reference_forbidden",
      })
      requireReadableFeature(c, actor, {
        key: "offering",
        message: "offering_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    if (command.contract) {
      requireReadableFeature(c, actor, { key: "contract", message: "contract_reference_forbidden" })
    }
    const quotation =
      command.status === "confirmed"
        ? await new ReadSubmittedQuotation(context).execute({
            id: command.quotation_id,
            revision: command.quotation_revision,
          })
        : null
    const authorizeContract = new AuthorizeOrderContract(context)
    const guard =
      command.contract && quotation
        ? await authorizeContract.execute({
            ...command.contract,
            customerId: quotation.customerId,
            currency: quotation.payload.currency,
            date: c.var.businessDateOf(actor.now.toISOString()),
          })
        : null
    const repository = new OrderRepository(context)
    const recordOrder = new RecordOrder(context, { orderRepository: repository })
    const result = await recordOrder.execute({
      ...command,
      contractProof: guard,
      key: key.data,
      procedure: c.env.SALES_QUOTATION_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: command.status === "confirmed" ? command.application_number : null,
        procedure: c.env.SALES_QUOTATION_PROCEDURE,
      }),
      isApprovalWaivedAtListPrice: parseOrderApprovalWaiver(
        c.env.ORDER_APPROVAL_WAIVED_AT_LIST_PRICE,
      ),
      isAllocated: await new IsOrderAllocated(context).execute({ id: command.id }),
      quotation,
      isQuotationCurrent:
        quotation !== null &&
        (await new IsQuotationCurrent(context).execute({
          id: command.quotation_id,
          revision: command.quotation_revision,
          today: c.var.businessDateOf(actor.now.toISOString()),
        })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
