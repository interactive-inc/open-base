import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { AffiliationReferences } from "@/api/http/external/affiliation-references"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { RecordAffiliationRole } from "@open-base/core/external/affiliation/application/record-affiliation-role"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { AffiliationRoleRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-role.repository"

const params = z.strictObject({ affiliation: z.uuid().lowercase() })
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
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
    const actor = await c.var.requireEmployedActor(
      "affiliation:read",
      "person:read",
      "organization:read",
    )
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const { affiliation } = c.req.valid("param")
    const query = c.req.valid("query")
    const affiliationRoleRepository = new AffiliationRoleRepository(context)
    const data = await affiliationRoleRepository.list(affiliation, query)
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
  zValidator("json", AffiliationChangeValue.affiliationRoleCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.affiliation_id !== c.req.valid("param").affiliation) {
      throw new HTTPException(400, { message: "affiliation_mismatch" })
    }
    const actor = await c.var.requireEmployedActor(
      "affiliation:write",
      "affiliation:read",
      "person:read",
      "organization:read",
    )
    const references = new AffiliationReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const affiliationsRepository = new AffiliationRepository(context)
    const rolesRepository = new AffiliationRoleRepository(context)
    const recordAffiliationRole = new RecordAffiliationRole(context, {
      affiliationsRepository,
      rolesRepository,
    })
    const result = await recordAffiliationRole.execute({
      ...command,
      key: key.data,
      today: references.today,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
