import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ResolutionArticlesValue } from "@open-base/core/governance/resolution/domain/values/resolution-articles.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordResolutionArticles } from "@open-base/core/governance/resolution/application/record-resolution-articles"
import { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、決議の省略に関する定款の定めのすべての版を記録した人と時刻とともに返し、読んだ版を監査に残す
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const actor = await c.var.requireEmployedActor("resolution:read")
  c.var.businessDateOf(actor.now.toISOString())

  const context = withRevisionAccess(c, actor)
  const resolutionArticlesRepository = new ResolutionArticlesRepository(context)
  const data = await resolutionArticlesRepository.history()
  return c.json({ data })
})

// @authorization permission - 在籍と株主総会と取締役会の参照と記録の権限を検査し、取締役会の決議の省略を定款で定めたかを、有効日を前の版より前にせず、定款の条の参照とともに版で足し、定款の解釈はしない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", ResolutionArticlesValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("resolution:write", "resolution:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const articlesRepository = new ResolutionArticlesRepository(context)
    const recordResolutionArticles = new RecordResolutionArticles(context, {
      articlesRepository,
    })
    const result = await recordResolutionArticles.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
