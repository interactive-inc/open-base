import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { linkedCatalogQuerySchema } from "@/api/http/linked-catalog-query.schema"
import {
  organizationFailure,
  prepareOrganizationActor,
} from "@/api/http/prepare-organization-actor"
import { organizationCommandSchema } from "@open-base/core/external/organization/domain/organization-command"
import { saveOrganization } from "@open-base/core/external/organization/application/save-organization"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と社外の組織の参照権限を検査し、外部リンクで引くときも読んだ組織の識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", linkedCatalogQuerySchema),
  async (c) => {
    const actor = await prepareOrganizationActor(c, "organization:read")
    const query = c.req.valid("query")
    const data = await new OrganizationRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、法人番号が別の組織と重ならないことを同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", organizationCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareOrganizationActor(c, "organization:write")
    const result = await saveOrganization(
      { organizations: new OrganizationRepository(actor) },
      command,
      key.data,
    )
    if (typeof result === "string") organizationFailure(result)
    return c.json(result)
  },
)
