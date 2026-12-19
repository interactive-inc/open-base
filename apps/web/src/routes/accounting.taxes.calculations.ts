import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTaxActor } from "@/api/http/prepare-tax-actor"
import { invoiceTaxRequestSchema } from "@open-base/core/accounting/tax/domain/schemas/tax-line.schema"
import { openTaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { openTaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と消費税の参照権限を検査する。端数処理を省くと自社の登録情報を読み、監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", invoiceTaxRequestSchema),
  async (c) => {
    const actor = await prepareTaxActor(c, "tax:read")
    const { rounding, ...input } = c.req.valid("json")
    const self = rounding ? null : await openTaxRegistrations(actor).self()
    const chosen = rounding ?? self?.invoice_rounding
    if (!chosen) throw new HTTPException(409, { message: "tax_rounding_unset" })
    const result = openTaxCalculator().invoice({ ...input, rounding: chosen })
    if (typeof result === "string") throw new HTTPException(422, { message: result })
    return c.json({
      ...result,
      rounding_source: rounding ? "request" : "profile",
      profile: self?.profile ?? null,
    })
  },
)
