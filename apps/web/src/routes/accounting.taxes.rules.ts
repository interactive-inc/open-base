import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { TaxDeductionRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-deduction.rule"
import { TaxRateRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-rate.rule"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"

// @authorization permission - 在籍と消費税の参照権限を検査する。規則の版は導入先の記録を含まない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    z.strictObject({ on: z.iso.date().optional(), period_starts_on: z.iso.date().optional() }),
  ),
  async (c) => {
    await c.var.requireEmployedActor("tax:read")
    const { on, period_starts_on } = c.req.valid("query")
    if (on === undefined) {
      return c.json({
        rates: TaxRateRules.TAX_RATE_VERSIONS,
        deductions: TaxDeductionRules.TAX_DEDUCTION_VERSIONS,
        caps: TaxDeductionRules.TAX_UNREGISTERED_CAP_VERSIONS,
      })
    }
    const taxCalculator = new TaxCalculator()
    const rules = taxCalculator.rules(on, period_starts_on)
    return c.json({ on, ...rules })
  },
)
