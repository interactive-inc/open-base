import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { OrganizationReferences } from "@/api/http/external/organization-references"
import { CheckDepartmentTreeService } from "@open-base/core/external/organization/domain/services/check-department-tree.service"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

const checkDepartmentTreeService = new CheckDepartmentTreeService()

const params = z.strictObject({ organization: z.uuid().lowercase() })
const querySchema = z.strictObject({ on: z.iso.date().optional() })

// @authorization permission - 在籍と社外の組織の参照権限を検査し、指定の日（既定は今日）に存在する部署をその日の名称と親で返し、読んだ部署の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:read")
    const references = new OrganizationReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const { organization } = c.req.valid("param")
    const on = c.req.valid("query").on ?? references.today
    const organizationRepository = new OrganizationRepository(context)
    const existing = await organizationRepository.exists(organization)
    if (!existing) {
      throw new HTTPException(404, { message: "organization_not_found" })
    }
    const organizationDepartmentRepository = new OrganizationDepartmentRepository(context)
    const tree = await organizationDepartmentRepository.readTree(organization)
    if (tree instanceof ApplicationError) {
      throw toHttpException(tree)
    }
    const data = checkDepartmentTreeService.departmentChartOn(tree.departments, on)
    const revisions = new Map(tree.departments.map((item) => [item.id, item.expected_revision + 1]))
    await actor.disclose(
      "organization_department",
      data.map((item) => ({ id: item.id, revision: revisions.get(item.id)! })),
    )
    return c.json({ on, data })
  },
)
