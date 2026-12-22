import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { depreciationInputRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/depreciation-input-rules"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { FixedAssetIntegration } from "@/api/http/accounting/fixed-asset-integration"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { fixedAssetInputSchema } from "@/api/http/accounting/fixed-asset-input"
import { RecordFixedAsset } from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"

const querySchema = catalogQuerySchema.safeExtend({
  status: z.enum(["pending", "in_service", "disposed", "sold", "withdrawn"]).optional(),
  method: z.enum(depreciationInputRules.FIXED_ASSET_METHODS).optional(),
  organization_unit_id: z.uuid().lowercase().optional(),
  municipality: z.string().trim().min(1).max(100).optional(),
})

// @authorization permission - 在籍と固定資産の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("fixed_asset:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const fixedAssetRepository = new FixedAssetRepository(context)
    const data = await fixedAssetRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と固定資産の変更権限を検査し、除却と売却は除却の権限と仕訳の参照権限を求め、基準以上の登録、償却の計算に依る訂正、除却と売却は申請の版を記録した人以外のSystemの承認を求め、組織の単位と締めた期間を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", fixedAssetInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const { type } = command.change
    const disposal = type === "disposal_requested" || type === "disposed"
    const actor = await c.var.requireEmployedActor(
      disposal ? "fixed_asset:dispose" : "fixed_asset:write",
      "fixed_asset:read",
    )
    const integration = new FixedAssetIntegration(c, actor)
    const context = withRevisionAccess(c, actor)
    const fixedAssetRepository = new FixedAssetRepository(context)
    const recordFixedAsset = new RecordFixedAsset(context, {
      fixedAssetRepository,
      accountId: actor.accountId,
      thresholdYen: integration.thresholdYen,
      authorize: integration.authorize,
      organizationUnit: integration.organizationUnit,
      openPeriod: integration.openPeriod,
      journal: type === "disposed" ? integration.journal() : null,
    })
    const result = await recordFixedAsset.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
