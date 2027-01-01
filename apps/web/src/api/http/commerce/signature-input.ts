import { SignatureChangeValue } from "@open-base/core/commerce/signature/domain/values/signature-change.value"
import { z } from "zod"

const text = z.string().trim().min(1).max(200)
const id = z.uuid().lowercase()
const revision = z.number().int().min(1).max(2147483647)

/**
 * 署名の記録の一つの版。送った日と外の書類は送った版から、締結の日、署名した日、返ってきた原本は締結した版で入れ、ほかの版では
 * null で渡す。
 */
export const signatureInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 書類の題。 */
    name: text,
    /** 書類が指す商談、見積、契約、購買の版。どれも指さなければ null。 */
    subject: z
      .strictObject({
        type: z.enum(["opportunity", "quotation", "contract", "purchase"]),
        id,
        revision,
      })
      .nullable(),
    /** 署名する人。送る順に並べ、控えを受け取るだけの人は入れない。 */
    signers: z.array(
      z.strictObject({
        name: text,
        /** 送る先の、社外の連絡先の版。台帳に無ければ null。 */
        contact: z.strictObject({ id, revision }).nullable(),
        /** この人が署名した日。分からなければ null。 */
        signed_on: z.iso.date().nullable(),
      }),
    ),
    /** 送る書類（original）と、署名が済んで返ってきた書類（signed）。 */
    documents: z.array(
      z.strictObject({
        role: z.enum(["original", "signed"]),
        attachment_id: id,
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        file_name: z.string().min(1).max(255),
        content_type: z.string().min(1).max(255),
        byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      }),
    ),
    /** 送るのに使った外の署名の製品と、その製品が書類に付けた ID。 */
    external_document: z
      .strictObject({ service: text, id: text.regex(/^[\x21-\x7e]+$/) })
      .nullable(),
    status: z.enum(["prepared", "sent", "completed", "cancelled"]),
    sent_on: z.iso.date().nullable(),
    /** 署名を待つ期限の日。準備と送付の版で決める。省くと前の版のまま、null で期限なしにする。 */
    expires_on: z.iso.date().nullable().optional(),
    /** 全員の署名がそろった日。 */
    completed_on: z.iso.date().nullable(),
    /** 書類に記載された取引。金額の記載が無いときは金額と通貨を共に null にする。 */
    transaction: z
      .strictObject({
        on: z.iso.date(),
        counterparty_name: text,
        currency: z
          .string()
          .regex(/^[A-Z]{3}$/)
          .nullable(),
        amount_minor: z.number().int().nullable(),
      })
      .nullable()
      .optional(),
    /** この版を足した理由。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(SignatureChangeValue.isConsistent, "inconsistent signature")
