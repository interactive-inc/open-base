import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { OrganizationReferences } from "@/api/http/external/organization-references"
import { DeleteOrganizationDepartment } from "@open-base/core/external/organization/application/delete-organization-department"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

const params = z.strictObject({
  organization: z.uuid().lowercase(),
  department: z.uuid().lowercase(),
})
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、その組織の部署だけを読んだ最新の版で全ての版ごと消す。別の部署の親か統合先、メモ、所属、連絡先からの参照が残れば断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:write", "organization:read")
    const references = new OrganizationReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const { organization, department } = c.req.valid("param")
    const departmentsRepository = new OrganizationDepartmentRepository(context)
    const deleteOrganizationDepartment = new DeleteOrganizationDepartment(context, {
      departmentsRepository,
      ...references.departmentDeletion,
    })
    const result = await deleteOrganizationDepartment.execute({
      id: department,
      ...c.req.valid("query"),
      organizationId: organization,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
