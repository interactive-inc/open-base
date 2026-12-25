import { z } from "zod"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 電話かFAXの番号。書き方をそろえてから、長さを確かめる。 */
const number = z.string().overwrite(ContactChangeValue.plainNumber).min(1).max(50)

/** 宣伝のメールの同意か拒否を最後に受けた日と、その根拠。 */
const marketingEvent = z.strictObject({
  on: date,
  evidence: z.strictObject({
    kind: z.enum(["form", "document", "email", "verbal", "business_card", "other"]),
    reference: z.string().trim().min(1).max(200).nullable(),
  }),
})

/** 電話かFAXを断られた日と、相手の言葉。 */
const refusal = z.strictObject({ on: date, note: z.string().trim().min(1).nullable() })

/**
 * 連絡先の一つの版。持ち主と手段はそれぞれ一つだけ指定する。住所の都道府県と市区町村、電話とFAXを断られた記録は省ける。
 * 省けば、記録が無い（null）とみなす。メールが届かなかった日は、省けば同じアドレスの前の版から引き継ぐ。
 */
export const contactInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    owner: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: id }),
      z.strictObject({ type: z.literal("affiliation"), affiliation_id: id }),
      z.strictObject({ type: z.literal("organization"), organization_id: id }),
      z.strictObject({ type: z.literal("department"), organization_id: id, department_id: id }),
    ]),
    channel: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("email"), address: z.email().max(254) }),
      z.strictObject({ type: z.literal("phone"), number }),
      z.strictObject({ type: z.literal("fax"), number }),
      z.strictObject({
        type: z.literal("address"),
        country: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .nullable(),
        postal_code: z.string().trim().min(1).max(20).nullable(),
        /** 都道府県か州。 */
        region: z.string().trim().min(1).nullable().default(null),
        /** 市区町村。 */
        city: z.string().trim().min(1).nullable().default(null),
        /** 町名、番地、建物。分けていない住所は、全体をここに入れる。 */
        lines: z.array(z.string().trim().min(1).max(200)),
      }),
    ]),
    purpose: z.enum(["general", "work", "billing", "shipping"]),
    valid_from: date.nullable(),
    valid_until: date.nullable(),
    marketing_email: z
      .strictObject({ consent: marketingEvent.nullable(), refusal: marketingEvent.nullable() })
      .nullable(),
    /** 電話を断られた日と理由。電話番号だけが持つ。 */
    call_refusal: refusal.nullable().default(null),
    /** FAXを断られた日と理由。FAXの番号だけが持つ。 */
    fax_refusal: refusal.nullable().default(null),
    /** メールが届かなかった日。メールアドレスだけが持つ。 */
    undeliverable_on: date.nullable().optional(),
    status: z.enum(["active", "voided"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(ContactChangeValue.isConsistent, "inconsistent contact")
