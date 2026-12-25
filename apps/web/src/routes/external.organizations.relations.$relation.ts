import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteOrganizationRelation } from "@open-base/core/external/organization/application/delete-organization-relation"
import { OrganizationRelationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-relation.repository"

const params = z.strictObject({ relation: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、読んだ最新の版で組織どうしの関係を全ての版ごと消す。版を削除と同じバッチで照合する
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:write", "organization:read")
    const context = withRevisionAccess(c, actor)
    const relationsRepository = new OrganizationRelationRepository(context)
    const deleteOrganizationRelation = new DeleteOrganizationRelation(context, {
      relationsRepository,
    })
    const result = await deleteOrganizationRelation.execute({
      id: c.req.valid("param").relation,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
