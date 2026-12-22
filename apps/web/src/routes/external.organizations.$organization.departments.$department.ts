import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsPartyReferencedByAffiliations } from "@open-base/core/external/affiliation/interface/queries/is-party-referenced-by-affiliations"
import { IsOwnerReferencedByContacts } from "@open-base/core/external/contact/interface/queries/is-owner-referenced-by-contacts"
import { DeleteOrganizationDepartment } from "@open-base/core/external/organization/application/delete-organization-department"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

const params = z.strictObject({
  organization: z.uuid().lowercase(),
  department: z.uuid().lowercase(),
})
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、その組織の部署だけを読んだ最新の版で全ての版ごと消す。別の部署の親か統合先、メモ、所属、連絡先からの参照が残れば断り、版を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:write", "organization:read")
    const context = withRevisionAccess(c, actor)
    const { organization, department } = c.req.valid("param")
    const departmentsRepository = new OrganizationDepartmentRepository(context)
    const deleteOrganizationDepartment = new DeleteOrganizationDepartment(context, {
      departmentsRepository,
    })
    const isReferenced =
      (await new IsPartyReferencedByAffiliations(context).execute({
        type: "department",
        id: department,
      })) ||
      (await new IsOwnerReferencedByContacts(context).execute({
        type: "department",
        id: department,
      }))
    const result = await deleteOrganizationDepartment.execute({
      id: department,
      ...c.req.valid("query"),
      isReferenced,
      organizationId: organization,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
