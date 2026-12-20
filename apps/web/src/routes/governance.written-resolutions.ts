import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareResolutionActor, resolutionFailure } from "@/api/http/prepare-resolution-actor"
import {
  MEETING_BODIES,
  writtenResolutionCommandSchema,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import { saveWrittenResolution } from "@open-base/core/governance/resolution/application/save-written-resolution"
import { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({
  body: z.enum(MEETING_BODIES).optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、決議の省略の提案の最新の版を会議体で絞って、固定した対象者の版とともに返し、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareResolutionActor(c, "resolution:read")
    const query = c.req.valid("query")
    const data = await new WrittenResolutionRepository(actor).list({ ...query, history: false })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主総会と取締役会の参照と記録の権限を検査し、決議の省略の提案の版を、対象者と監査役と提案した人をCompanyの取締役と監査役の任期の提案した日の版で固定して足し、対象者と監査役の同じ人物を二度数えず、取締役会の提案は提案した日に有効な定款の定めを求め、意思表示が記録された提案は取り下げだけを許す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", writtenResolutionCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareResolutionActor(c, "resolution:write")
    const result = await saveWrittenResolution(
      {
        proposals: new WrittenResolutionRepository(actor),
        consents: new WrittenConsentRepository(actor),
        articles: new ResolutionArticlesRepository(actor),
      },
      command,
      key.data,
      { today: actor.today, freeze: actor.freeze },
    )
    if (typeof result === "string") resolutionFailure(result)
    return c.json(result)
  },
)
