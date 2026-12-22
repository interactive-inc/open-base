import { FacilityGuards } from "@/api/http/facility-guards"
import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteAsset } from "@open-base/core/asset/equipment/application/delete-asset"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"

const params = z.strictObject({ equipment: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と備品台帳の変更権限を検査し、備品か施設を読んだ最新の版で全ての版ごと消す。予約のどれかの版が施設を指していれば断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("equipment:write", "equipment:read")

    const facilities = new FacilityGuards(c, actor.now)
    const context = withRevisionAccess(c, actor)
    const { equipment: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const assetRepository = new AssetRepository(context)
    const deleteAsset = new DeleteAsset(context, {
      assetRepository,
      unreferenced: facilities.unreferenced,
    })
    const result = await deleteAsset.execute({ id, expected_revision })
    if (result === "asset_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
