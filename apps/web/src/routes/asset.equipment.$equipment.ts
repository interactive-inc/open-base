import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareAssetActor } from "@/api/http/prepare-asset-actor"
import { deleteAsset } from "@open-base/core/asset/equipment/application/delete-asset"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"

const factory = createFactory<HonoEnv>()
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
    const actor = await prepareAssetActor(c, "equipment:write")
    const { equipment: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deleteAsset(
      new AssetRepository(actor),
      { id, expected_revision },
      actor.unreferenced,
    )
    if (result === "asset_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
