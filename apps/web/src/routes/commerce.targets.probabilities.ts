import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { targetProbabilityInputSchema } from "@/api/http/commerce/target-probability-input"
import { RecordTargetProbability } from "@open-base/core/commerce/target/application/record-target-probability"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"

const querySchema = catalogQuerySchema.safeExtend({ active_on: z.iso.date().optional() })

// @authorization permission - 在籍と営業目標の参照権限を検査し、期間ごとの段階の確度を返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("target:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const targetProbabilityRepository = new TargetProbabilityRepository(context)
    const data = await targetProbabilityRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と営業目標の変更権限を検査し、期間ごとの確度を定義か改定の版として足し、同じ期間の二つ目の確度を拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", targetProbabilityInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("target:write", "target:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const targetProbabilityRepository = new TargetProbabilityRepository(context)
    const recordTargetProbability = new RecordTargetProbability(context, {
      targetProbabilityRepository,
    })
    const result = await recordTargetProbability.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
