import { organizationRelationInputSchema } from "@/api/http/external/organization-relation-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordOrganizationRelation } from "@open-base/core/external/organization/application/record-organization-relation"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationRelationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-relation.repository"

const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    /** 関係のどちらかの側の組織。 */
    organization_id: z.uuid().lowercase().optional(),
    kind: z.enum(["member_of", "parent_of", "branch_of"]).optional(),
    /** この日に続いている関係だけを返す。省くと、終わった関係とこれから始まる関係も返す。 */
    on: z.iso.date().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と社外の組織の参照権限を検査し、組織と種類と日に合う関係の版を返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const relationsRepository = new OrganizationRelationRepository(context)
    const data = await relationsRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、二つの組織が記録されていることと、同じ組と種類の関係の期間が重ならないことを保存の前に確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", organizationRelationInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("organization:write", "organization:read")
    const context = withRevisionAccess(c, actor)
    const organizationsRepository = new OrganizationRepository(context)
    const relationsRepository = new OrganizationRelationRepository(context)
    const recordOrganizationRelation = new RecordOrganizationRelation(context, {
      organizationsRepository,
      relationsRepository,
    })
    const result = await recordOrganizationRelation.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
