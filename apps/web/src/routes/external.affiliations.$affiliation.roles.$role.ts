import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { affiliationFailure, prepareAffiliationActor } from "@/api/http/prepare-affiliation-actor"
import { deleteAffiliationRole } from "@open-base/core/external/affiliation/application/delete-affiliation-role"
import { AffiliationRoleRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-role.repository"

const factory = createFactory<HonoEnv>()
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
    const actor = await prepareAffiliationActor(c, "affiliation:write")
    const { affiliation, role } = c.req.valid("param")
    const result = await deleteAffiliationRole(
      { roles: new AffiliationRoleRepository(actor) },
      { id: role, ...c.req.valid("query") },
      affiliation,
    )
    if (typeof result === "string") affiliationFailure(result)
    return c.json(result)
  },
)
