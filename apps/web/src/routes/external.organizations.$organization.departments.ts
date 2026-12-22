import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { RecordOrganizationDepartment } from "@open-base/core/external/organization/application/record-organization-department"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

const params = z.strictObject({ organization: z.uuid().lowercase() })

// @authorization permission - 在籍と社外の組織の参照権限を検査し、組織の部署の版を返し、読んだ部署の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const { organization } = c.req.valid("param")
    const query = c.req.valid("query")
    const organizationDepartmentRepository = new OrganizationDepartmentRepository(context)
    const data = await organizationDepartmentRepository.list(organization, query)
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
  zValidator("json", OrganizationChangeValue.departmentCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.organization_id !== c.req.valid("param").organization) {
      throw new HTTPException(400, { message: "organization_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("organization:write", "organization:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const organizationsRepository = new OrganizationRepository(context)
    const departmentsRepository = new OrganizationDepartmentRepository(context)
    const recordOrganizationDepartment = new RecordOrganizationDepartment(context, {
      organizationsRepository,
      departmentsRepository,
    })
    const result = await recordOrganizationDepartment.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
