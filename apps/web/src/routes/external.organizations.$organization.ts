import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { OrganizationReferences } from "@/api/http/external/organization-references"
import { DeleteOrganization } from "@open-base/core/external/organization/application/delete-organization"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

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
    const actor = await c.var.requireEmployedActor("organization:write", "organization:read")
    const references = new OrganizationReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const organizationsRepository = new OrganizationRepository(context)
    const deleteOrganization = new DeleteOrganization(context, {
      organizationsRepository,
      ...references.deletion,
    })
    const result = await deleteOrganization.execute({
      id: c.req.valid("param").organization,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
