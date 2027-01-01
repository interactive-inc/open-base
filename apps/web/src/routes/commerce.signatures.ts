import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { signatureInputSchema } from "@/api/http/commerce/signature-input"
import { AreKnownContacts } from "@open-base/core/external/contact/interface/queries/are-known-contacts"
import { HasContractRevision } from "@open-base/core/commerce/contract/interface/queries/has-contract-revision"
import { HasOpportunityRevision } from "@open-base/core/commerce/opportunity/interface/queries/has-opportunity-revision"
import { ReadCancelledOpportunityIds } from "@open-base/core/commerce/opportunity/interface/queries/read-cancelled-opportunity-ids"
import { HasPurchaseRevision } from "@open-base/core/commerce/purchase/interface/queries/has-purchase-revision"
import { HasQuotationRevision } from "@open-base/core/commerce/quotation/interface/queries/has-quotation-revision"
import { RecordSignature } from "@open-base/core/commerce/signature/application/record-signature"
import { SignatureRepository } from "@open-base/core/commerce/signature/infrastructure/repositories/signature.repository"

/** 指す先の種類ごとに、その版が記録されているかを答える照会。 */
const HasSubjectRevision = {
  opportunity: HasOpportunityRevision,
  quotation: HasQuotationRevision,
  contract: HasContractRevision,
  purchase: HasPurchaseRevision,
}

const amount = z
  .string()
  .regex(/^-?[0-9]+$/)
  .transform(Number)
  .pipe(z.number().int())
  .optional()
const querySchema = catalogQuerySchema
  .safeExtend({
    status: z.enum(["prepared", "sent", "completed", "cancelled"]).optional(),
    subject_id: z.uuid().lowercase().optional(),
    external_document_id: z.string().trim().min(1).max(200).optional(),
    expires_by: z.iso.date().optional(),
    transaction_from: z.iso.date().optional(),
    transaction_to: z.iso.date().optional(),
    counterparty_name: z.string().trim().min(1).max(200).optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    min_amount_minor: amount,
    max_amount_minor: amount,
    transaction_status: z.enum(["unrecorded", "unpriced", "priced"]).optional(),
  })
  .refine(
    (query) =>
      !query.transaction_from ||
      !query.transaction_to ||
      query.transaction_from <= query.transaction_to,
  )
  .refine(
    (query) =>
      (query.min_amount_minor === undefined && query.max_amount_minor === undefined) ||
      (query.currency !== undefined &&
        (query.min_amount_minor ?? Number.MIN_SAFE_INTEGER) <=
          (query.max_amount_minor ?? Number.MAX_SAFE_INTEGER)),
  )
  .refine(
    (query) =>
      query.transaction_status !== "unrecorded" ||
      (!query.transaction_from && !query.transaction_to && !query.counterparty_name),
  )
  .refine(
    (query) =>
      !query.currency || !query.transaction_status || query.transaction_status === "priced",
  )

// @authorization permission - 在籍と署名の記録の参照権限を検査し、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("signature:read")
    const signatureRepository = new SignatureRepository(withRevisionAccess(c, actor))
    const query = c.req.valid("query")
    const data = await signatureRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と署名の記録の変更権限を検査する。指す先と宛先を選ぶ版では、その機能と参照権限を検査し、指す版が記録されていることを確かめる。足した書類の添付は、版の追記と同じバッチで紐付ける
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", signatureInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("signature:write", "signature:read")
    const contacts = command.signers.flatMap((signer) => signer.contact ?? [])
    // 送った後の版は指す先と宛先を変えられないので、それを読む権限は、選ぶ版だけに求める。
    if (command.status === "prepared" || command.expected_revision === 0) {
      if (command.subject) {
        requireReadableFeature(c, actor, {
          key: command.subject.type,
          message: `${command.subject.type}_reference_forbidden`,
        })
      }
      if (contacts.length > 0) {
        requireReadableFeature(c, actor, { key: "contact", message: "contact_reference_forbidden" })
      }
    }
    const context = withRevisionAccess(c, actor)
    const signatureRepository = new SignatureRepository(context)
    const recordSignature = new RecordSignature(context, { signatureRepository })
    const result = await recordSignature.execute({
      ...command,
      key: key.data,
      today: c.var.businessDateOf(actor.now.toISOString()),
      isSubjectKnown:
        command.subject === null ||
        (await new HasSubjectRevision[command.subject.type](context).execute(command.subject)),
      isSubjectCancelled:
        command.subject?.type === "opportunity" &&
        (await new ReadCancelledOpportunityIds(context).execute({ ids: [command.subject.id] }))
          .length > 0,
      areContactsKnown: await new AreKnownContacts(context).execute({ contacts }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
