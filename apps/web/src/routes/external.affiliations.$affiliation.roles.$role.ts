import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteAffiliationRole } from "@open-base/core/external/affiliation/application/delete-affiliation-role"
import { AffiliationRoleRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-role.repository"

const params = z.strictObject({ affiliation: z.uuid().lowercase(), role: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と所属の変更、人物、組織の参照権限を検査し、その所属の役割だけを読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "affiliation:write",
      "affiliation:read",
      "person:read",
      "organization:read",
    )
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const { affiliation, role } = c.req.valid("param")
    const rolesRepository = new AffiliationRoleRepository(context)
    const deleteAffiliationRole = new DeleteAffiliationRole(context, {
      rolesRepository,
    })
    const result = await deleteAffiliationRole.execute({
      id: role,
      ...c.req.valid("query"),
      affiliationId: affiliation,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
