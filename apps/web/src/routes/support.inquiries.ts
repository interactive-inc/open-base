import { parseInquiryRetentionDays } from "@/api/http/support/inquiry-retention-days"
import { inquiryInputSchema } from "@/api/http/support/inquiry-input"
import { readInquiryAssignee } from "@/api/http/support/read-inquiry-assignee"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { AreKnownOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/are-known-opportunities"
import { ReadCancelledOpportunityIds } from "@open-base/core/commerce/opportunity/interface/queries/read-cancelled-opportunity-ids"
import { IsPersonContact } from "@open-base/core/external/contact/interface/queries/is-person-contact"
import { IsKnownCounterparty } from "@open-base/core/external/counterparty/interface/queries/read-known-counterparty"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { AreKnownLeads } from "@open-base/core/marketing/lead/interface/queries/are-known-leads"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RecordInquiry } from "@open-base/core/support/inquiry/application/record-inquiry"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"

const uuid = z.uuid().lowercase().optional()
const querySchema = catalogQuerySchema
  .safeExtend({
    retention_review: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => value === "true"),
    person_id: uuid,
    organization_id: uuid,
    counterparty_id: uuid,
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    assignee_id: uuid,
    lead_id: uuid,
    opportunity_id: uuid,
    status: z
      .enum(["new", "in_progress", "waiting_on_customer", "resolved", "closed", "reopened"])
      .optional(),
  })
  .refine((q) => !q.retention_review || (!q.history && (!q.status || q.status === "closed")))

// @authorization permission - 在籍と問い合わせの参照権限を検査し、保存期間の点検には消去権限を求め、引き上げた事案は引き上げた事案の参照権限が無ければ返さず、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const query = c.req.valid("query")
    const actor = query.retention_review
      ? await c.var.requireEmployedActor("inquiry:read", "inquiry:erase")
      : await c.var.requireEmployedActor("inquiry:read")
    const context = withRevisionAccess(c, actor)
    const inquiryRepository = new InquiryRepository(context)
    if (query.retention_review) {
      if (!c.env.COMPANY_TIME_ZONE) {
        throw new HTTPException(503, { message: "company_time_zone_unavailable" })
      }
      const retention_days = parseInquiryRetentionDays(c.env.INQUIRY_RETENTION_DAYS)
      const data = await inquiryRepository.retentionReview(
        query,
        actor.permissionKeys.has("inquiry:escalated:read"),
        c.var.businessDateOf(actor.now.toISOString()),
        c.env.COMPANY_TIME_ZONE,
        retention_days,
      )
      return c.json({
        data,
        retention_days,
        next_offset: data.length === query.limit ? query.offset + query.limit : null,
      })
    }
    const data = await inquiryRepository.list(
      query,
      actor.permissionKeys.has("inquiry:escalated:read"),
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と問い合わせの参照と変更の権限を検査し、相手と、書いたリードと商談を各所有者の公開操作で、担当者をSystemの主体で確かめ、状態の遷移と個人番号を拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", inquiryInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("inquiry:write", "inquiry:read")
    // 相手は最初の版から変えないので、相手を読む権限は最初の版だけに求める。
    if (command.expected_revision === 0) {
      if (command.requester.type !== "employee" && command.requester.type !== "unknown") {
        requireReadableFeature(c, actor, {
          key: command.requester.type,
          message: `${command.requester.type}_reference_forbidden`,
        })
      }
      if (command.requester.type === "person" && command.requester.contact_id !== null) {
        requireReadableFeature(c, actor, {
          key: "contact",
          message: "contact_reference_forbidden",
        })
      }
    }
    // リードと商談を省いた版は、前の版のものを引き継ぐだけなので、読む権限を求めない。
    if (command.lead_id) {
      requireReadableFeature(c, actor, { key: "lead", message: "lead_reference_forbidden" })
    }
    if (command.opportunity_id) {
      requireReadableFeature(c, actor, {
        key: "opportunity",
        message: "opportunity_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const inquiriesRepository = new InquiryRepository(context)
    const isKnownRequester =
      command.expected_revision === 0 &&
      ((command.requester.type === "person" &&
        (await new IsKnownPerson(context).execute({ id: command.requester.person_id }))) ||
        (command.requester.type === "organization" &&
          (await new IsKnownOrganization(context).execute({
            id: command.requester.organization_id,
          }))) ||
        (command.requester.type === "counterparty" &&
          (await new IsKnownCounterparty(context).execute({
            id: command.requester.counterparty_id,
          }))))
    const isRequesterContact =
      command.expected_revision === 0 &&
      command.requester.type === "person" &&
      command.requester.contact_id !== null &&
      (await new IsPersonContact(context).execute({
        contactId: command.requester.contact_id,
        personId: command.requester.person_id,
      }))
    const recordInquiry = new RecordInquiry(context, {
      inquiriesRepository,
    })
    const result = await recordInquiry.execute({
      ...command,
      key: key.data,
      now: actor.now,
      canReadEscalated: actor.permissionKeys.has("inquiry:escalated:read"),
      isKnownRequester,
      isRequesterContact,
      assignee:
        command.assignee_id === null
          ? null
          : await readInquiryAssignee(context, command.assignee_id),
      isKnownLead:
        typeof command.lead_id === "string" &&
        (await new AreKnownLeads(context).execute({ ids: [command.lead_id] })),
      isKnownOpportunity:
        typeof command.opportunity_id === "string" &&
        (await new AreKnownOpportunities(context).execute({ ids: [command.opportunity_id] })),
      isOpportunityCancelled:
        typeof command.opportunity_id === "string" &&
        (await new ReadCancelledOpportunityIds(context).execute({ ids: [command.opportunity_id] }))
          .length > 0,
      isKnownEmployee:
        command.requester.type === "employee" &&
        (await c.var.employees.exists(
          command.requester.employee_id,
          c.var.businessDateOf(actor.now.toISOString()),
        )),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
