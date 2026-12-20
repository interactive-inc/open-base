import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareFixedAssetActor } from "@/api/http/prepare-fixed-asset-actor"
import { readPropertyTaxAssets } from "@open-base/core/accounting/fixed-asset/application/read-property-tax-assets"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({ year: z.coerce.number().int().min(1990).max(2999) })

// @authorization permission - 在籍と固定資産の参照権限を検査し、1月1日に持っていた資産を所在の市町村ごとに返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareFixedAssetActor(c, "fixed_asset:read")
    const { records, ...result } = await readPropertyTaxAssets(
      { assets: new FixedAssetRepository(actor) },
      c.req.valid("query").year,
    )
    await actor.disclose("fixed_asset", records)
    return c.json(result)
  },
)
