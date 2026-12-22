import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadPropertyTaxAssets } from "@open-base/core/accounting/fixed-asset/interface/queries/read-property-tax-assets"

const querySchema = z.strictObject({ year: z.coerce.number().int().min(1990).max(2999) })

// @authorization permission - 在籍と固定資産の参照権限を検査し、1月1日に持っていた資産を所在の市町村ごとに返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("fixed_asset:read")
    const context = withRevisionAccess(c, actor)
    const readPropertyTaxAssets = new ReadPropertyTaxAssets(context)
    const { records, ...result } = await readPropertyTaxAssets.execute({
      year: c.req.valid("query").year,
    })
    await actor.disclose("fixed_asset", records)
    return c.json(result)
  },
)
