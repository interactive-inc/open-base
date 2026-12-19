import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTaxActor } from "@/api/http/prepare-tax-actor"
import {
  TAX_DEDUCTION_VERSIONS,
  TAX_UNREGISTERED_CAP_VERSIONS,
} from "@open-base/core/accounting/tax/domain/catalogs/tax-deduction.catalog"
import { TAX_RATE_VERSIONS } from "@open-base/core/accounting/tax/domain/catalogs/tax-rate.catalog"
import { openTaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と消費税の参照権限を検査する。規則の版は導入先の記録を含まない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    z.strictObject({ on: z.iso.date().optional(), period_starts_on: z.iso.date().optional() }),
  ),
  async (c) => {
    await prepareTaxActor(c, "tax:read")
    const { on, period_starts_on } = c.req.valid("query")
    if (on === undefined)
      return c.json({
        rates: TAX_RATE_VERSIONS,
        deductions: TAX_DEDUCTION_VERSIONS,
        caps: TAX_UNREGISTERED_CAP_VERSIONS,
      })
    return c.json({ on, ...openTaxCalculator().rules(on, period_starts_on) })
  },
)
