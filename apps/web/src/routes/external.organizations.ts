import { organizationInputSchema } from "@/api/http/external/organization-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { linkedCatalogQuerySchema } from "@/api/http/linked-catalog-query.schema"
import { toQueriedLink } from "@/api/http/external/to-queried-link"
import { CounterpartyOrganizationIdsSql } from "@open-base/core/external/counterparty/interface/queries/counterparty-organization-ids-sql"
import { OpenLeadOrganizationIdsSql } from "@open-base/core/marketing/lead/interface/queries/open-lead-organization-ids-sql"
import { RecordOrganization } from "@open-base/core/external/organization/application/record-organization"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

const text = z.string().trim().min(1).optional()
const count = z.coerce.number().int().min(0).optional()
const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true")

const querySchema = linkedCatalogQuerySchema.safeExtend({
  region: text,
  industry: text,
  min_employee_count: count,
  max_employee_count: count,
  min_annual_revenue_yen: count,
  max_annual_revenue_yen: count,
  /** 決算の月がこの月の組織だけを返す。 */
  fiscal_year_end_month: z.coerce.number().int().min(1).max(12).optional(),
  /** どの取引先も指していない組織だけを返す。 */
  without_counterparty: flag,
  /** 進行中のリードが指していない組織だけを返す。 */
  without_open_lead: flag,
})

// @authorization permission - 在籍と社外の組織の参照権限を検査し、条件に合う組織の版を返す。取引先かリードの無い組織に絞るときは、その機能と参照権限も検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    if (query.without_counterparty) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    if (query.without_open_lead) {
      requireReadableFeature(c, actor, { key: "lead", message: "lead_reference_forbidden" })
    }
    const counterpartyOrganizationIds = new CounterpartyOrganizationIdsSql()
    const openLeadOrganizationIds = new OpenLeadOrganizationIdsSql()
    const organizationRepository = new OrganizationRepository(context)
    const data = await organizationRepository.list({
      ...query,
      link: toQueriedLink(query),
      excluding: [
        ...(query.without_counterparty ? [counterpartyOrganizationIds.execute()] : []),
        ...(query.without_open_lead ? [openLeadOrganizationIds.execute()] : []),
      ],
    })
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
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const organizationsRepository = new OrganizationRepository(context)
    const registrationsRepository = new OrganizationRegistrationRepository(context)
    const recordOrganization = new RecordOrganization(context, {
      organizationsRepository,
      registrationsRepository,
    })
    const result = await recordOrganization.execute({ ...command, key: key.data, today })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
