import { z } from "zod"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"

/** 問い合わせの一つの版。台帳にいない相手は、名乗った名前と住所を受け取ったまま渡す。 */
export const inquiryInputSchema = z.strictObject({
  id: inquiryFieldsRules.id,
  expected_revision: inquiryFieldsRules.revision,
  subject: z.string().trim().min(1).max(inquiryFieldsRules.MAX_INQUIRY_SUBJECT),
  body: z.string().trim().min(1).max(inquiryFieldsRules.MAX_INQUIRY_BODY),
  channel: z.enum(inquiryFieldsRules.INQUIRY_CHANNELS),
  received_at: z.iso.datetime({ offset: true }),
  requester: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("person"),
      person_id: inquiryFieldsRules.id,
      contact_id: inquiryFieldsRules.id.nullable(),
    }),
    z.strictObject({ type: z.literal("organization"), organization_id: inquiryFieldsRules.id }),
    z.strictObject({ type: z.literal("counterparty"), counterparty_id: inquiryFieldsRules.id }),
    z.strictObject({ type: z.literal("employee"), employee_id: inquiryFieldsRules.id }),
    z.strictObject({
      type: z.literal("unknown"),
      name: inquiryFieldsRules.asGiven(200),
      address: inquiryFieldsRules.asGiven(500).nullable(),
      corporate_number: z
        .string()
        .regex(/^\d{13}$/u)
        .nullable(),
    }),
  ]),
  customer_type: z.enum(inquiryFieldsRules.CUSTOMER_TYPES).nullable(),
  assignee_id: inquiryFieldsRules.id.nullable(),
  status: z.enum(inquiryFieldsRules.INQUIRY_STATUSES),
  reason: inquiryFieldsRules.reason,
})

/** 対応の経過の一件。相手への回答は送った経路を持ち、社内のメモは経路を持たない。 */
export const inquiryEntryInputSchema = z
  .strictObject({
    id: inquiryFieldsRules.id,
    expected_revision: z.literal(0),
    inquiry_id: inquiryFieldsRules.id,
    kind: z.enum(["response", "note"]),
    channel: z.enum(inquiryFieldsRules.INQUIRY_CHANNELS).nullable(),
    corrects_id: inquiryFieldsRules.id.nullable(),
    body: z.string().trim().min(1).max(inquiryFieldsRules.MAX_INQUIRY_BODY),
  })
  .refine(
    (value) => (value.kind === "response") === (value.channel !== null),
    "a response has a channel and a note has none",
  )
  .refine((value) => value.corrects_id !== value.id, "an entry cannot correct itself")

/** 台帳にいない相手を社外の人物か組織に結び付ける記録の一つの版。 */
export const inquiryLinkInputSchema = z
  .strictObject({
    id: inquiryFieldsRules.id,
    expected_revision: inquiryFieldsRules.revision,
    inquiry_id: inquiryFieldsRules.id,
    target: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: inquiryFieldsRules.id }),
      z.strictObject({ type: z.literal("organization"), organization_id: inquiryFieldsRules.id }),
    ]),
    basis: z.enum(["human_confirmed", "corporate_number_match"]),
    evidence: z.enum(["reply", "call", "document", "meeting", "corporate_number", "other"]),
    status: z.enum(["proposed", "confirmed", "rejected", "withdrawn"]),
    reason: inquiryFieldsRules.reason,
  })
  .refine(
    (value) =>
      value.basis !== "corporate_number_match" ||
      (value.target.type === "organization" && value.evidence === "corporate_number"),
    "a corporate number match links an organization with the corporate number as evidence",
  )

/** カスタマーハラスメントの事案の一つの版。引き上げた版だけが引き上げ先のロールを持つ。 */
export const inquiryHarassmentInputSchema = z
  .strictObject({
    id: inquiryFieldsRules.id,
    expected_revision: inquiryFieldsRules.revision,
    inquiry_id: inquiryFieldsRules.id,
    raised_on: inquiryFieldsRules.date,
    raised_by_employee_id: inquiryFieldsRules.id,
    action: z.enum(["flagged", "escalated"]),
    escalated_to: z.string().min(3).max(100).nullable(),
    reason: inquiryFieldsRules.reason,
  })
  .refine(
    (value) => (value.action === "escalated") === (value.escalated_to !== null),
    "an escalation names the role and a flag does not",
  )

/** 問い合わせの内容の消去。理由は自由記述にせず、区分で渡す。 */
export const inquiryErasureInputSchema = z.strictObject({
  inquiry_id: inquiryFieldsRules.id,
  basis: z.enum(["retention_expired", "individual_number"]),
})
