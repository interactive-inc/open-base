import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { organizationFailure } from "@/api/http/organization-references"
import { organizationRegistrationSchema } from "@open-base/core/external/organization/interface/organization-registration.schema"
import { RegisterOrganization } from "@open-base/core/external/organization/application/register-organization"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、外部リンクの一致だけで組織を探し、別々の組織に付いた外部リンクでは選ばずに何も書かない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", organizationRegistrationSchema),
  async (c) => {
    const registration = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await c.var.requireEmployedActor("organization:write", "organization:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const organizationsRepository = new OrganizationRepository(context)
    const registrationsRepository = new OrganizationRegistrationRepository(context)
    const registerOrganization = new RegisterOrganization(context, {
      organizationsRepository,
      registrationsRepository,
      newId: () => crypto.randomUUID(),
    })
    const result = await registerOrganization.execute({ ...registration, key: key.data })
    if (typeof result === "string") organizationFailure(result)
    if ("failure" in result)
      return c.json({ error: result.failure, organization_ids: result.organization_ids }, 409)
    return c.json(result)
  },
)
