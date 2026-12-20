import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareOrganizationActor } from "@/api/http/prepare-organization-actor"
import { departmentChartOn } from "@open-base/core/external/organization/domain/policies/check-department-tree.policy"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ organization: z.uuid().lowercase() })
const querySchema = z.strictObject({ on: z.iso.date().optional() })

// @authorization permission - 在籍と社外の組織の参照権限を検査し、指定の日（既定は今日）に存在する部署をその日の名称と親で返し、読んだ部署の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareOrganizationActor(c, "organization:read")
    const { organization } = c.req.valid("param")
    const on = c.req.valid("query").on ?? actor.today
    if (!(await new OrganizationRepository(actor).exists(organization)))
      throw new HTTPException(404, { message: "organization_not_found" })
    const tree = await new OrganizationDepartmentRepository(actor).readTree(organization)
    if (tree === "overflow")
      throw new HTTPException(409, { message: "organization_department_limit" })
    const data = departmentChartOn(tree.departments, on)
    const revisions = new Map(tree.departments.map((item) => [item.id, item.expected_revision + 1]))
    await actor.disclose(
      "organization_department",
      data.map((item) => ({ id: item.id, revision: revisions.get(item.id)! })),
    )
    return c.json({ on, data })
  },
)
