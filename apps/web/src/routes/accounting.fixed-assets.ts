import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareFixedAssetActor } from "@/api/http/prepare-fixed-asset-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import {
  FIXED_ASSET_METHODS,
  fixedAssetCommandSchema,
} from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-command"
import { saveFixedAsset } from "@open-base/core/accounting/fixed-asset/application/save-fixed-asset"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({
  status: z.enum(["pending", "in_service", "disposed", "sold", "withdrawn"]).optional(),
  method: z.enum(FIXED_ASSET_METHODS).optional(),
  organization_unit_id: z.uuid().lowercase().optional(),
  municipality: z.string().trim().min(1).max(100).optional(),
})

// @authorization permission - 在籍と固定資産の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareFixedAssetActor(c, "fixed_asset:read")
    const query = c.req.valid("query")
    const data = await new FixedAssetRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と固定資産の変更権限を検査し、除却と売却は除却の権限と仕訳の参照権限を求め、基準以上の登録、償却の計算に依る訂正、除却と売却は申請の版を記録した人以外のSystemの承認を求め、組織の単位と締めた期間を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", fixedAssetCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const { type } = command.change
    const disposal = type === "disposal_requested" || type === "disposed"
    const actor = await prepareFixedAssetActor(
      c,
      disposal ? "fixed_asset:dispose" : "fixed_asset:write",
    )
    const result = await saveFixedAsset(
      { assets: new FixedAssetRepository(actor) },
      command,
      key.data,
      actor.fixedAsset(type === "disposed"),
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
