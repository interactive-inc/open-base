import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { verifyBearer } from "@/api/http/verify-bearer"
import { taxDeductionInputRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-deduction-input-rules"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"

// @authorization permission - 在籍と消費税の参照権限を検査する。取引先の登録情報を読んだときは監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", taxDeductionInputRules.taxDeductionRequestSchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("tax:read")
    const { supplier, ...input } = c.req.valid("json")
    let found = null
    if (!(typeof supplier === "string")) {
      const taxRegistrations = new TaxRegistrations(withRevisionAccess(c, actor))
      found = await taxRegistrations.supplierOn(supplier.counterparty_id, input.taxed_on)
    }
    const status = typeof supplier === "string" ? supplier : (found?.supplier ?? "unregistered")
    if (!taxDeductionInputRules.isCompleteDeduction({ ...input, supplier: status }))
      throw new HTTPException(400, { message: "tax_period_required" })
    const taxCalculator = new TaxCalculator()
    const result = taxCalculator.deduction({ ...input, supplier: status })
    if (typeof result === "string") throw new HTTPException(422, { message: result })
    return c.json({ ...result, supplier: status, registration: found })
  },
)
