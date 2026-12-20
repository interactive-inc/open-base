import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareFixedAssetActor } from "@/api/http/prepare-fixed-asset-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { fixedAssetRunCommandSchema } from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-run-command"
import { FIXED_ASSET_MONTH_PATTERN } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import { recordFixedAssetRun } from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset-run"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import { FixedAssetRunRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset-run.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({
  through_month: z.string().regex(FIXED_ASSET_MONTH_PATTERN).optional(),
  fiscal_year_starts_on: z.iso.date().optional(),
})

// @authorization permission - 在籍と固定資産の参照権限を検査し、読んだ償却の記録の版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareFixedAssetActor(c, "fixed_asset:read")
    const query = c.req.valid("query")
    const data = await new FixedAssetRunRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍、固定資産の償却の権限、仕訳の参照権限を検査し、締めた期間を拒み、期間の締めと特例の上限を同じバッチで照合し、仕訳の下書きを同じバッチで作る
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", fixedAssetRunCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareFixedAssetActor(c, "fixed_asset:depreciate")
    const result = await recordFixedAssetRun(
      { runs: new FixedAssetRunRepository(actor), assets: new FixedAssetRepository(actor) },
      command,
      key.data,
      actor.run(),
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
