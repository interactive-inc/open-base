import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  organizationFailure,
  prepareOrganizationActor,
} from "@/api/http/prepare-organization-actor"
import { organizationRegistrationSchema } from "@open-base/core/external/organization/domain/organization-command"
import { registerOrganization } from "@open-base/core/external/organization/application/register-organization"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、外部リンクの一致だけで組織を探し、別々の組織に付いた外部リンクでは選ばずに何も書かない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", organizationRegistrationSchema),
  async (c) => {
    const registration = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareOrganizationActor(c, "organization:write")
    const result = await registerOrganization(
      {
        organizations: new OrganizationRepository(actor),
        registrations: new OrganizationRegistrationRepository(actor),
        newId: () => crypto.randomUUID(),
      },
      registration,
      key.data,
    )
    if (typeof result === "string") organizationFailure(result)
    if ("failure" in result)
      return c.json({ error: result.failure, organization_ids: result.organization_ids }, 409)
    return c.json(result)
  },
)
