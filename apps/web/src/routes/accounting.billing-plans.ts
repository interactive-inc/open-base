import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { billingPlanInputSchema } from "@/api/http/accounting/billing-plan-input"
import { isSaleBasisUsable } from "@/api/http/accounting/is-sale-basis-usable"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { RecordBillingPlan } from "@open-base/core/accounting/billing/application/record-billing-plan"
import { BillingPlanRepository } from "@open-base/core/accounting/billing/infrastructure/repositories/billing-plan.repository"

const querySchema = catalogQuerySchema
  .safeExtend({
    counterparty_id: z.uuid().lowercase().optional(),
    basis_id: z.uuid().lowercase().optional(),
    billing_by: z.iso.date().optional(),
    view: z.literal("unbilled").optional(),
  })
  .refine((query) => !query.history || !query.view)

// @authorization permission - 在籍と請求の予定の参照権限を検査し、相手、元の記録、請求する日で絞り、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("billing:read")
    const query = c.req.valid("query")
    const billingPlanRepository = new BillingPlanRepository(withRevisionAccess(c, actor))
    const data =
      query.view === "unbilled"
        ? await billingPlanRepository.unbilled(query)
        : await billingPlanRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と請求の予定の変更権限を検査し、予定を立てる版と直す版では取引先の機能と参照権限を、元の記録を指す最初の版では受注、案件、契約の機能と参照権限を検査して、相手の名前と版が最新で、元の記録が同じ相手のものかを保存の前に確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", billingPlanInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("billing:write", "billing:read")
    // 請求済みにする版と請求前に戻す版は、相手を変えない。
    const namesCounterparty = command.change.type === "planned" || command.change.type === "revised"
    if (namesCounterparty) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    // 元の記録は最初の版から変えないので、元の記録を読む権限は最初の版だけに求める。
    const basis = command.expected_revision === 0 ? command.basis : null
    if (basis) {
      requireReadableFeature(c, actor, {
        key: basis.type,
        message: "billing_plan_basis_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const billingPlanRepository = new BillingPlanRepository(context)
    const recordBillingPlan = new RecordBillingPlan(context, { billingPlanRepository })
    const result = await recordBillingPlan.execute({
      ...command,
      key: key.data,
      today: c.var.businessDateOf(actor.now.toISOString()),
      isCounterpartyCurrent:
        namesCounterparty &&
        (await new IsCustomerVersionCurrent(context).execute(command.counterparty)),
      isBasisUsable:
        basis === null ||
        (await isSaleBasisUsable(context, { basis, counterpartyId: command.counterparty.id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
