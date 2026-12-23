import { z } from "zod"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 宣伝のメールの同意か拒否を最後に受けた日と、その根拠。 */
const marketingEvent = z.strictObject({
  on: date,
  evidence: z.strictObject({
    kind: z.enum(["form", "document", "email", "verbal", "business_card", "other"]),
    reference: z.string().trim().min(1).max(200).nullable(),
  }),
})

/** 連絡先の一つの版。持ち主と手段はそれぞれ一つだけ指定する。 */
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
      z.strictObject({ type: z.literal("phone"), number: z.string().trim().min(1).max(50) }),
      z.strictObject({
        type: z.literal("address"),
        country: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .nullable(),
        postal_code: z.string().trim().min(1).max(20).nullable(),
        lines: z.array(z.string().trim().min(1).max(200)).min(1).max(4),
      }),
    ]),
    purpose: z.enum(["general", "work", "billing", "shipping"]),
    valid_from: date.nullable(),
    valid_until: date.nullable(),
    marketing_email: z
      .strictObject({ consent: marketingEvent.nullable(), refusal: marketingEvent.nullable() })
      .nullable(),
    status: z.enum(["active", "voided"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(ContactChangeValue.isConsistent, "inconsistent contact")
