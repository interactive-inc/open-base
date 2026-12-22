import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { linkedCatalogQuerySchema } from "@/api/http/linked-catalog-query.schema"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { RecordOrganization } from "@open-base/core/external/organization/application/record-organization"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

// @authorization permission - 在籍と社外の組織の参照権限を検査し、外部リンクで引くときも読んだ組織の識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", linkedCatalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const organizationRepository = new OrganizationRepository(context)
    const data = await organizationRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、法人番号が別の組織と重ならないことを同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", OrganizationChangeValue.schema),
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
    const recordOrganization = new RecordOrganization(context, {
      organizationsRepository,
    })
    const result = await recordOrganization.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
