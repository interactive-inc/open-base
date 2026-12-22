import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { verifyBearer } from "@/api/http/verify-bearer"
import { taxLineRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-line-rules"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"

// @authorization permission - 在籍と消費税の参照権限を検査する。端数処理を省くと自社の登録情報を読み、監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", taxLineRules.invoiceTaxRequestSchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("tax:read")
    const { rounding, ...input } = c.req.valid("json")
    let self = null
    if (!rounding) {
      const taxRegistrations = new TaxRegistrations(withRevisionAccess(c, actor))
      self = await taxRegistrations.self()
    }
    const chosen = rounding ?? self?.invoice_rounding
    if (!chosen) throw new HTTPException(409, { message: "tax_rounding_unset" })
    const taxCalculator = new TaxCalculator()
    const result = taxCalculator.invoice({ ...input, rounding: chosen })
    if (typeof result === "string") throw new HTTPException(422, { message: result })
    return c.json({
      ...result,
      rounding_source: rounding ? "request" : "profile",
      profile: self?.profile ?? null,
    })
  },
)
