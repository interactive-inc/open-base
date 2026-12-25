import { organizationInputSchema } from "@/api/http/external/organization-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { linkedCatalogQuerySchema } from "@/api/http/linked-catalog-query.schema"
import { toQueriedLink } from "@/api/http/external/to-queried-link"
import { RecordOrganization } from "@open-base/core/external/organization/application/record-organization"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

const text = z.string().trim().min(1).optional()
const count = z.coerce.number().int().min(0).optional()

const querySchema = linkedCatalogQuerySchema.safeExtend({
  region: text,
  industry: text,
  min_employee_count: count,
  max_employee_count: count,
})

// @authorization permission - 在籍と社外の組織の参照権限を検査し、条件に合う組織の版を返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const organizationRepository = new OrganizationRepository(context)
    const data = await organizationRepository.list({ ...query, link: toQueriedLink(query) })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、法人番号が別の組織と重ならないことを保存の前に確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", organizationInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("organization:write", "organization:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const organizationsRepository = new OrganizationRepository(context)
    const registrationsRepository = new OrganizationRegistrationRepository(context)
    const recordOrganization = new RecordOrganization(context, {
      organizationsRepository,
      registrationsRepository,
    })
    const result = await recordOrganization.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
