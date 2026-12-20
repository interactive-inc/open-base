import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { affiliationFailure, prepareAffiliationActor } from "@/api/http/prepare-affiliation-actor"
import { affiliationCommandSchema } from "@open-base/core/external/affiliation/domain/affiliation-command"
import { saveAffiliation } from "@open-base/core/external/affiliation/application/save-affiliation"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"

const factory = createFactory<HonoEnv>()
const uuid = z.uuid().lowercase().optional()
const querySchema = z
  .strictObject({
    id: z.uuid().optional(),
    search: z.string().trim().min(1).max(200).optional(),
    person_id: uuid,
    organization_id: uuid,
    department_id: uuid,
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と所属、人物、組織の参照権限を検査し、読んだ所属の識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareAffiliationActor(c, "affiliation:read")
    const query = c.req.valid("query")
    const data = await new AffiliationRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と所属の変更、人物、組織の参照権限を検査し、人物と組織と部署の期間を公開操作で確かめ、同じ組織と部署の期間の重なりを拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", affiliationCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareAffiliationActor(c, "affiliation:write")
    const result = await saveAffiliation(
      { affiliations: new AffiliationRepository(actor) },
      command,
      key.data,
      actor.references,
    )
    if (typeof result === "string") affiliationFailure(result)
    return c.json(result)
  },
)
