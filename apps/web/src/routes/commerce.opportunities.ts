import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordOpportunity } from "@open-base/core/commerce/opportunity/application/record-opportunity"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { AreKnownPeople } from "@open-base/core/external/person/interface/queries/are-known-people"
import { opportunityInputSchema } from "@/api/http/commerce/opportunity-input"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const workforceId = z
  .string()
  .regex(/^\S{1,128}$/)
  .optional()

const querySchema = catalogQuerySchema.safeExtend({
  stage_id: z.uuid().lowercase().optional(),
  owner_employee_id: workforceId,
  organization_unit_id: workforceId,
})

// @authorization permission - 在籍と商談台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:read")
    const context = withRevisionAccess(c, actor)
    const repository = new OpportunityRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と商談台帳の変更権限を検査し、取引先か関係者のある商談を書くときは、いつもその台帳の参照権限も求める。担当の従業員と部署は、変えるときに今日あることを確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", opportunityInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("opportunity:write", "opportunity:read")
    if (command.customer_id !== null) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "customer_reference_forbidden",
      })
    }
    const people = command.stakeholders.map((stakeholder) => stakeholder.person_id)
    if (people.length > 0) {
      requireReadableFeature(c, actor, { key: "person", message: "person_reference_forbidden" })
    }
    const context = withRevisionAccess(c, actor)
    const repository = new OpportunityRepository(context)
    const opportunityStageRepository = new OpportunityStageRepository(context)
    const recordOpportunity = new RecordOpportunity(context, {
      opportunityRepository: repository,
      opportunityStageRepository,
    })
    const result = await recordOpportunity.execute({
      ...command,
      key: key.data,
      isCustomerActive:
        command.customer_id !== null &&
        (await new IsPartyActive(context).execute({
          id: command.customer_id,
          role: "customer",
          date: c.var.businessDateOf(actor.now.toISOString()),
        })),
      isOwnerActive:
        command.owner_employee_id !== null &&
        (await c.var.employees.allActiveOn(
          [command.owner_employee_id],
          c.var.businessDateOf(actor.now.toISOString()),
        )),
      isOrganizationUnitActive:
        command.organization_unit_id !== null &&
        (await new ReadOrganizationUnits(c).isActiveOn(
          command.organization_unit_id,
          c.var.businessDateOf(actor.now.toISOString()),
        )),
      areStakeholdersKnown:
        people.length === 0 || (await new AreKnownPeople(context).execute({ ids: people })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
