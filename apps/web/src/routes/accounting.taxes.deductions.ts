import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTaxActor } from "@/api/http/prepare-tax-actor"
import {
  isCompleteDeduction,
  taxDeductionRequestSchema,
} from "@open-base/core/accounting/tax/domain/schemas/tax-deduction-input.schema"
import { openTaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { openTaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と消費税の参照権限を検査する。取引先の登録情報を読んだときは監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", taxDeductionRequestSchema),
  async (c) => {
    const actor = await prepareTaxActor(c, "tax:read")
    const { supplier, ...input } = c.req.valid("json")
    const found =
      typeof supplier === "string"
        ? null
        : await openTaxRegistrations(actor).supplierOn(supplier.counterparty_id, input.taxed_on)
    const status = typeof supplier === "string" ? supplier : (found?.supplier ?? "unregistered")
    if (!isCompleteDeduction({ ...input, supplier: status }))
      throw new HTTPException(400, { message: "tax_period_required" })
    const result = openTaxCalculator().deduction({ ...input, supplier: status })
    if (typeof result === "string") throw new HTTPException(422, { message: result })
    return c.json({ ...result, supplier: status, registration: found })
  },
)
