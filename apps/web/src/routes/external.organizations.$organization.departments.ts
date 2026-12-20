import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import {
  organizationFailure,
  prepareOrganizationActor,
} from "@/api/http/prepare-organization-actor"
import { departmentCommandSchema } from "@open-base/core/external/organization/domain/organization-command"
import { saveOrganizationDepartment } from "@open-base/core/external/organization/application/save-organization-department"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ organization: z.uuid().lowercase() })

// @authorization permission - 在籍と社外の組織の参照権限を検査し、組織の部署の版を返し、読んだ部署の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareOrganizationActor(c, "organization:read")
    const { organization } = c.req.valid("param")
    const query = c.req.valid("query")
    const data = await new OrganizationDepartmentRepository(actor).list(organization, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、組織の部署の木を読んで親と統合先、期間の包含、循環を確かめ、読んだ木が変わっていないことを同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", departmentCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.organization_id !== c.req.valid("param").organization)
      throw new HTTPException(400, { message: "organization_mismatch" })
    const actor = await prepareOrganizationActor(c, "organization:write")
    const result = await saveOrganizationDepartment(
      {
        organizations: new OrganizationRepository(actor),
        departments: new OrganizationDepartmentRepository(actor),
      },
      command,
      key.data,
    )
    if (typeof result === "string") organizationFailure(result)
    return c.json(result)
  },
)
