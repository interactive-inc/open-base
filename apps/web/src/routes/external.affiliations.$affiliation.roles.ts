import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { affiliationFailure, prepareAffiliationActor } from "@/api/http/prepare-affiliation-actor"
import { affiliationRoleCommandSchema } from "@open-base/core/external/affiliation/domain/affiliation-command"
import { saveAffiliationRole } from "@open-base/core/external/affiliation/application/save-affiliation-role"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { AffiliationRoleRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-role.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ affiliation: z.uuid().lowercase() })
const querySchema = z
  .strictObject({
    id: z.uuid().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と所属、人物、組織の参照権限を検査し、決裁の流れでの役割を記録した人と根拠とともに返し、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareAffiliationActor(c, "affiliation:read")
    const { affiliation } = c.req.valid("param")
    const query = c.req.valid("query")
    const data = await new AffiliationRoleRepository(actor).list(affiliation, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と所属の変更、人物、組織の参照権限を検査し、取り消していない所属に、同じ所属で重ならない役割を根拠と確かめた日とともに記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", affiliationRoleCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.affiliation_id !== c.req.valid("param").affiliation)
      throw new HTTPException(400, { message: "affiliation_mismatch" })
    const actor = await prepareAffiliationActor(c, "affiliation:write")
    const result = await saveAffiliationRole(
      {
        affiliations: new AffiliationRepository(actor),
        roles: new AffiliationRoleRepository(actor),
      },
      command,
      key.data,
      actor.today,
    )
    if (typeof result === "string") affiliationFailure(result)
    return c.json(result)
  },
)
