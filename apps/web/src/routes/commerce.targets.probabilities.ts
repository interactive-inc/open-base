import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTargetActor } from "@/api/http/prepare-target-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { targetProbabilityCommandSchema } from "@open-base/core/commerce/target/domain/target-command"
import { saveTargetProbability } from "@open-base/core/commerce/target/application/save-target-probability"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({ active_on: z.iso.date().optional() })

// @authorization permission - 在籍と営業目標の参照権限を検査し、期間ごとの段階の確度を返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareTargetActor(c, "target:read")
    const query = c.req.valid("query")
    const data = await new TargetProbabilityRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と営業目標の変更権限を検査し、期間ごとの確度を定義か改定の版として足し、同じ期間の二つ目の確度を拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", targetProbabilityCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareTargetActor(c, "target:write")
    const result = await saveTargetProbability(
      { probabilities: new TargetProbabilityRepository(actor) },
      command,
      key.data,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
