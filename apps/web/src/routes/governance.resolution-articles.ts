import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareResolutionActor, resolutionFailure } from "@/api/http/prepare-resolution-actor"
import { resolutionArticlesCommandSchema } from "@open-base/core/governance/resolution/domain/resolution-command"
import { saveResolutionArticles } from "@open-base/core/governance/resolution/application/save-resolution-articles"
import { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、決議の省略に関する定款の定めのすべての版を記録した人と時刻とともに返し、読んだ版を監査に残す
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const actor = await prepareResolutionActor(c, "resolution:read")
  return c.json({ data: await new ResolutionArticlesRepository(actor).history() })
})

// @authorization permission - 在籍と株主総会と取締役会の参照と記録の権限を検査し、取締役会の決議の省略を定款で定めたかを、有効日を前の版より前にせず、定款の条の参照とともに版で足し、定款の解釈はしない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", resolutionArticlesCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareResolutionActor(c, "resolution:write")
    const result = await saveResolutionArticles(
      { articles: new ResolutionArticlesRepository(actor) },
      command,
      key.data,
    )
    if (typeof result === "string") resolutionFailure(result)
    return c.json(result)
  },
)
