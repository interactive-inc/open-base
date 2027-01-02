import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordQuotation } from "@open-base/core/commerce/quotation/application/record-quotation"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { AreListPricesCorrect } from "@open-base/core/catalog/offering/interface/queries/are-list-prices-correct"
import { AreOfferingsCurrent } from "@open-base/core/catalog/offering/interface/queries/are-offerings-current"
import { IsPriceListActive } from "@open-base/core/catalog/offering/interface/queries/is-price-list-active"
import { IsOpportunityQualified } from "@open-base/core/commerce/opportunity/interface/queries/is-opportunity-qualified"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { quotationInputSchema } from "@/api/http/commerce/quotation-input"
import { QuotationRepository } from "@open-base/core/commerce/quotation/infrastructure/repositories/quotation.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と見積台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema
      .safeExtend({
        customer_id: z.uuid().lowercase().optional(),
        customer_name: z.string().trim().min(1).max(200).optional(),
        issued_from: z.iso.date().optional(),
        issued_to: z.iso.date().optional(),
        currency: z
          .string()
          .regex(/^[A-Z]{3}$/)
          .optional(),
        min_amount_minor: z
          .string()
          .regex(/^\d+$/)
          .transform(Number)
          .pipe(z.number().int().nonnegative())
          .optional(),
        max_amount_minor: z
          .string()
          .regex(/^\d+$/)
          .transform(Number)
          .pipe(z.number().int().nonnegative())
          .optional(),
        status: z.enum(["submitted", "withdrawn", "draft"]).optional(),
        opportunity_id: z.uuid().lowercase().optional(),
        number: z.string().trim().min(1).max(200).optional(),
      })
      .refine((q) => !q.issued_from || !q.issued_to || q.issued_from <= q.issued_to)
      .refine(
        (q) =>
          (q.min_amount_minor === undefined && q.max_amount_minor === undefined) ||
          Boolean(
            q.currency &&
            (q.min_amount_minor ?? 0) <= (q.max_amount_minor ?? Number.MAX_SAFE_INTEGER),
          ),
      ),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("quotation:read", "opportunity:read")
    const context = withRevisionAccess(c, actor)
    const repository = new QuotationRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と見積台帳の変更権限を検査し、取り下げのほかは、取引先と商品、宛先のある見積では社外の人物の台帳の参照権限も求める
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", quotationInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "quotation:write",
      "quotation:read",
      "opportunity:read",
    )
    const checksReferences = command.status !== "withdrawn"
    if (checksReferences) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "customer_reference_forbidden",
      })
      requireReadableFeature(c, actor, {
        key: "offering",
        message: "offering_reference_forbidden",
      })
    }
    if (checksReferences && command.recipient_person_id !== undefined) {
      requireReadableFeature(c, actor, { key: "person", message: "person_reference_forbidden" })
    }
    const context = withRevisionAccess(c, actor)
    const repository = new QuotationRepository(context)
    const recordQuotation = new RecordQuotation(context, {
      quotationRepository: repository,
    })
    const today = c.var.businessDateOf(actor.now.toISOString())
    const result = await recordQuotation.execute({
      ...command,
      key: key.data,
      today,
      isCustomerActive:
        checksReferences &&
        (await new IsPartyActive(context).execute({
          id: command.customer_id,
          role: "customer",
          date: today,
        })),
      isCustomerCurrent:
        checksReferences &&
        (await new IsCustomerVersionCurrent(context).execute({
          id: command.customer_id,
          revision: command.customer_revision,
          name: command.customer_name,
        })),
      areOfferingsCurrent:
        checksReferences &&
        (await new AreOfferingsCurrent(context).execute({ items: command.lines, date: today })),
      isOpportunityQualified:
        checksReferences &&
        (await new IsOpportunityQualified(context).execute({
          id: command.opportunity_id,
          customer: command.customer_id,
        })),
      isPriceListActive:
        checksReferences &&
        command.price_list_id !== undefined &&
        (await new IsPriceListActive(context).execute({ id: command.price_list_id })),
      areListPricesCorrect:
        checksReferences &&
        (await new AreListPricesCorrect(context).execute({
          currency: command.currency,
          price_list_id: command.price_list_id,
          items: command.lines,
          date: today,
        })),
      isRecipientKnown:
        checksReferences &&
        command.recipient_person_id !== undefined &&
        (await new IsKnownPerson(context).execute({ id: command.recipient_person_id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
