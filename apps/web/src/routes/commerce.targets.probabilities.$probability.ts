import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteTargetProbability } from "@open-base/core/commerce/target/application/delete-target-probability"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"

const params = z.strictObject({ probability: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と営業目標の変更権限を検査し、読んだ最新の版で期間の確度を全ての版ごと消す。見込みの写しが使った確度は断り、版を削除と同じバッチで照合する
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("target:write", "target:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const targetProbabilityRepository = new TargetProbabilityRepository(context)
    const deleteTargetProbability = new DeleteTargetProbability(context, {
      targetProbabilityRepository,
    })
    const result = await deleteTargetProbability.execute({
      id: c.req.valid("param").probability,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
