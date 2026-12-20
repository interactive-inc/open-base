import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  organizationFailure,
  prepareOrganizationActor,
} from "@/api/http/prepare-organization-actor"
import { deleteOrganization } from "@open-base/core/external/organization/application/delete-organization"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ organization: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、読んだ最新の版で組織を全ての版ごと消す。部署、メモ、所属、連絡先、取引先、問い合わせ、個人情報の第三者提供、株主名簿からの参照が残れば断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareOrganizationActor(c, "organization:write")
    const result = await deleteOrganization(
      { organizations: new OrganizationRepository(actor) },
      { id: c.req.valid("param").organization, ...c.req.valid("query") },
      actor.deletion,
    )
    if (typeof result === "string") organizationFailure(result)
    return c.json(result)
  },
)
