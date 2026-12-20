import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareRegulationActor } from "@/api/http/prepare-regulation-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import {
  regulationCommandSchema,
  regulationKindSchema,
} from "@open-base/core/governance/regulation/domain/regulation-command"
import { saveRegulation } from "@open-base/core/governance/regulation/application/save-regulation"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({
  status: z.enum(["draft", "established", "cancelled"]).optional(),
  kind: regulationKindSchema.optional(),
  expires_by: z.iso.date().optional(),
})

// @authorization permission - 在籍と規程の参照権限を検査し、下書きを含むすべての版を返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareRegulationActor(c, "regulation:read")
    const query = c.req.valid("query")
    const data = await new RegulationRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と規程の参照と変更の権限を検査し、確定は下書きを記録した人以外のSystemの承認を求め、更新の担当者の在籍と原本の添付を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", regulationCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareRegulationActor(c, "regulation:write")
    const result = await saveRegulation(
      { regulations: new RegulationRepository(actor) },
      command,
      key.data,
      actor.regulation,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
