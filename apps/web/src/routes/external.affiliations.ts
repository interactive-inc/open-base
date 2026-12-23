import { affiliationInputSchema } from "@/api/http/external/affiliation-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { ReadDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import { RecordAffiliation } from "@open-base/core/external/affiliation/application/record-affiliation"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"

const uuid = z.uuid().lowercase().optional()
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    search: z.string().trim().min(1).max(200).optional(),
    person_id: uuid,
    organization_id: uuid,
    department_id: uuid,
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と所属、人物、組織の参照権限を検査し、読んだ所属の識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "affiliation:read",
      "person:read",
      "organization:read",
    )
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const affiliationRepository = new AffiliationRepository(context)
    const data = await affiliationRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と所属の変更、人物、組織の参照権限を検査し、人物と組織と部署の期間を公開操作で確かめ、同じ組織と部署の期間の重なりを拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", affiliationInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "affiliation:write",
      "affiliation:read",
      "person:read",
      "organization:read",
    )
    const context = withRevisionAccess(c, actor)
    // 人物と組織は最初の版から変えないので、最初の版だけで確かめる。
    const isFirst = command.expected_revision === 0
    const isPersonKnown =
      isFirst && (await new IsKnownPerson(context).execute({ id: command.person_id }))
    const isOrganizationKnown =
      isFirst && (await new IsKnownOrganization(context).execute({ id: command.organization_id }))
    const department =
      command.department_id !== null && command.status === "active"
        ? await new ReadDepartmentPeriods(context).execute({
            organizationId: command.organization_id,
            id: command.department_id,
          })
        : null
    const affiliationsRepository = new AffiliationRepository(context)
    const recordAffiliation = new RecordAffiliation(context, {
      affiliationsRepository,
    })
    const result = await recordAffiliation.execute({
      ...command,
      key: key.data,
      isPersonKnown,
      isOrganizationKnown,
      departmentPeriods: department?.periods ?? null,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
