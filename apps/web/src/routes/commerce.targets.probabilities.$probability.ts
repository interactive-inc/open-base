import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTargetActor } from "@/api/http/prepare-target-actor"
import { deleteTargetProbability } from "@open-base/core/commerce/target/application/delete-target-probability"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ probability: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と営業目標の変更権限を検査し、読んだ最新の版で期間の確度を全ての版ごと消す。見込みの写しが使った確度は断り、版を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareTargetActor(c, "target:write")
    const result = await deleteTargetProbability(new TargetProbabilityRepository(actor), {
      id: c.req.valid("param").probability,
      ...c.req.valid("query"),
    })
    if (typeof result === "string")
      throw new HTTPException(/_(not_found|unavailable)$/.test(result) ? 404 : 409, {
        message: result,
      })
    return c.json(result)
  },
)
