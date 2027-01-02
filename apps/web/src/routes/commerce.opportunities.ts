import { ReadOpportunityOrders } from "@open-base/core/commerce/order/interface/queries/read-opportunity-orders"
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
import { AreKnownCampaigns } from "@open-base/core/marketing/campaign/interface/queries/are-known-campaigns"
import { CampaignBranchesSql } from "@open-base/core/marketing/campaign/interface/queries/campaign-branches-sql"
import { AreKnownLeads } from "@open-base/core/marketing/lead/interface/queries/are-known-leads"
import { opportunityInputSchema } from "@/api/http/commerce/opportunity-input"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const workforceId = z
  .string()
  .regex(/^\S{1,128}$/)
  .optional()

const querySchema = catalogQuerySchema
  .safeExtend({
    stage_id: z.uuid().lowercase().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    owner_employee_id: workforceId,
    organization_unit_id: workforceId,
    lead_id: z.uuid().lowercase().optional(),
    /** 下に置いたキャンペーンの商談も返す。キャンペーンの集計の数と一致する。 */
    campaign_id: z.uuid().lowercase().optional(),
    /** 省くと、識別子で一つを読むときのほかは、取り消した商談を返さない。 */
    status: z.enum(["active", "cancelled"]).optional(),
    reconcile: z.literal("orders").optional(),
  })
  .refine((query) => !query.history || !query.reconcile)

// @authorization permission - 在籍と商談台帳の参照権限、照合時は受注の参照権限も検査し、キャンペーンで絞るときは、下のキャンペーンを読むのでその機能と参照権限も検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:read")
    const context = withRevisionAccess(c, actor)
    const repository = new OpportunityRepository(context)
    const query = c.req.valid("query")
    if (query.reconcile) {
      requireReadableFeature(c, actor, { key: "order", message: "order_reference_forbidden" })
    }
    if (query.campaign_id !== undefined) {
      requireReadableFeature(c, actor, {
        key: "campaign",
        message: "campaign_reference_forbidden",
      })
    }
    const campaignBranches = new CampaignBranchesSql()
    const data = await repository.list({
      ...query,
      campaigns:
        query.campaign_id === undefined
          ? undefined
          : campaignBranches.execute({ ids: [query.campaign_id] }),
    })
    const comparisons =
      query.reconcile && data.length
        ? await new ReadOpportunityOrders(context).execute({ opportunities: data })
        : null
    if (comparisons && !(await repository.areCurrent(data))) {
      throw new HTTPException(409, { message: "opportunity_revision_conflict" })
    }
    return c.json({
      data: comparisons
        ? data.map((item) => ({ ...item, order_review: comparisons.get(item.id) }))
        : data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と商談台帳の変更権限を検査し、取引先か関係者のある商談を書くときは、いつもその台帳の参照権限も求める。リードとキャンペーンは、書いた版でだけ参照権限を求める。担当の従業員と部署は、変えるときに今日あることを確かめる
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
    // リードとキャンペーンを省いた版は、前の版のものを引き継ぐだけなので、読む権限を求めない。
    if (command.lead_id) {
      requireReadableFeature(c, actor, { key: "lead", message: "lead_reference_forbidden" })
    }
    if (command.campaign_id) {
      requireReadableFeature(c, actor, {
        key: "campaign",
        message: "campaign_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const today = c.var.businessDateOf(actor.now.toISOString())
    const repository = new OpportunityRepository(context)
    const opportunityStageRepository = new OpportunityStageRepository(context)
    const recordOpportunity = new RecordOpportunity(context, {
      opportunityRepository: repository,
      opportunityStageRepository,
    })
    const result = await recordOpportunity.execute({
      ...command,
      key: key.data,
      today,
      isCustomerActive:
        command.customer_id !== null &&
        (await new IsPartyActive(context).execute({
          id: command.customer_id,
          role: "customer",
          date: today,
        })),
      isOwnerActive:
        command.owner_employee_id !== null &&
        (await c.var.employees.allActiveOn([command.owner_employee_id], today)),
      isOrganizationUnitActive:
        command.organization_unit_id !== null &&
        (await new ReadOrganizationUnits(c).isActiveOn(command.organization_unit_id, today)),
      areStakeholdersKnown:
        people.length === 0 || (await new AreKnownPeople(context).execute({ ids: people })),
      isLeadKnown:
        typeof command.lead_id === "string" &&
        (await new AreKnownLeads(context).execute({ ids: [command.lead_id] })),
      isCampaignKnown:
        typeof command.campaign_id === "string" &&
        (await new AreKnownCampaigns(context).execute({ ids: [command.campaign_id] })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
