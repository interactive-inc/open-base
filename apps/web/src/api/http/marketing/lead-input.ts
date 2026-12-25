import { z } from "zod"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = z.string().trim().min(1)

/** 電話かFAXの番号。全角の数字と記号は半角にそろえる。 */
const number = z.string().normalize("NFKC").trim().min(1)

/** 電話かFAXを断られた日と、相手の言葉。 */
const refusal = z.strictObject({ on: date, note: text.nullable() })

/** 宣伝のメールの同意か拒否を最後に受けた日と、その根拠。 */
const marketingEvent = z.strictObject({
  on: date,
  evidence: z.strictObject({
    kind: z.enum(["form", "document", "email", "verbal", "business_card", "other"]),
    reference: text.nullable(),
  }),
})

/**
 * リードの一つの版。分からない項目は null で渡す。省いた項目を空とみなさないので、訂正で値を消してしまうことが無い。会社名の
 * 読みとメールが届かなかった日は省け、省けば前の版から引き継ぐ。会社名かメールアドレスを変えた版には引き継がない。
 */
export const leadInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    company_name: text.nullable(),
    company_name_kana: text.max(200).nullable().optional(),
    organization_id: id.nullable(),
    person_name: text.nullable(),
    person_id: id.nullable(),
    department: text.nullable(),
    title: text.nullable(),
    phone: number.nullable(),
    mobile_phone: number.nullable(),
    fax: number.nullable(),
    email: z.email().max(254).nullable(),
    /** メールが届かなかった日。また届くようになれば null で外す。 */
    email_undeliverable_on: date.nullable().optional(),
    address: z
      .strictObject({
        postal_code: text.nullable(),
        region: text.nullable(),
        city: text.nullable(),
        lines: z.array(text),
      })
      .nullable(),
    website: z.url({ protocol: /^https?$/ }).nullable(),
    industry: text.nullable(),
    employee_count: z.number().int().min(0).nullable(),
    source: text.nullable(),
    acquired_on: date.nullable(),
    /** 取引を始めた状態には、取引開始だけでする。取引を始めたリードを直すときは、そのまま送る。 */
    status: z.enum(["new", "working", "nurturing", "excluded", "converted"]),
    excluded_reason: z
      .enum(["duplicate", "refused", "unreachable", "not_target", "closed", "other"])
      .nullable(),
    duplicate_of_id: id.nullable(),
    call_refusal: refusal.nullable(),
    /** FAXを断られた日と理由。省けば、記録が無いとみなす。 */
    fax_refusal: refusal.nullable().default(null),
    marketing_email: z
      .strictObject({ consent: marketingEvent.nullable(), refusal: marketingEvent.nullable() })
      .nullable(),
    owner_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    note: text.nullable(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: text.optional(),
  })
  .refine(LeadChangeValue.isConsistent, "inconsistent lead")
  .refine(LeadChangeValue.isReadableInList, "lead too long")
