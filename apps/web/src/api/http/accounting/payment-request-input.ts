import { z } from "zod"
import { PaymentRequestChangeValue } from "@open-base/core/procurement/payment-request/domain/values/payment-request-change.value"

const id = z.uuid().lowercase()
const text = z.string().trim().min(1).max(200)
/** ほかの台帳の記録の、ある版。 */
const version = z.strictObject({ id, revision: z.number().int().min(1).max(2147483647) })

/** 支払依頼の一つの版。支払方法、口座、備考、承認の番号は、無ければ null で渡す。 */
export const paymentRequestInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 何の支払か。 */
    name: text,
    /** 払う相手。名前だけでよい。取引先の台帳にある相手は識別子と版も指し、名前を台帳と同じにする。 */
    payee: z.strictObject({ name: text, counterparty: version.nullable() }),
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** 払う額。税込で、通貨の最小の単位。 */
    amount_minor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    /** 請求書に書かれた日付。先の日も書ける。 */
    issued_on: z.iso.date(),
    /** 支払の期日。 */
    installments: z
      .array(z.strictObject({ due_on: z.iso.date(), amount_minor: z.number().int().positive() }))
      .min(2)
      .optional(),
    due_on: z.iso.date(),
    method: z
      .enum([
        "bank_transfer",
        "account_transfer",
        "cash",
        "electronic_record_claim",
        "factoring",
        "other",
      ])
      .nullable(),
    /** 振込先の口座。その取引先の、使用中の口座の最新の版。 */
    bank_account: version.nullable(),
    /** この依頼で払う購買。どれも、その取引先に発注したもの。 */
    purchase_ids: z.array(id),
    /** 請求書などの証憑。前の版の証憑を先頭に並べ、足すものを後ろに付ける。 */
    evidence: z.array(
      z.strictObject({
        attachment_id: id,
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        file_name: z.string().min(1).max(255),
        content_type: z.string().min(1).max(255),
        byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        /** 電子で受け取ったもの（electronic）か、紙を読み取ったもの（scan）か。 */
        form: z.enum(["electronic", "scan"]),
        /** 受け取った日。 */
        received_on: z.iso.date(),
      }),
    ),
    note: z.string().trim().min(1).nullable(),
    status: z.enum(["draft", "approved", "voided", "discarded"]),
    /** 承認した申請の番号。承認と取り消しの版だけに付ける。 */
    application_number: z.number().int().positive().max(2147483647).nullable(),
    /** この版を足した理由。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(PaymentRequestChangeValue.isConsistent, "inconsistent request")
