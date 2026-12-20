import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 連絡先の持ち主。社外の人物、所属、組織、組織の部署のどれか一つ。最初の版から変えない。 */
export const contactOwnerSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("person"), person_id: id }),
  z.strictObject({ type: z.literal("affiliation"), affiliation_id: id }),
  z.strictObject({ type: z.literal("organization"), organization_id: id }),
  z.strictObject({ type: z.literal("department"), organization_id: id, department_id: id }),
])
export type ContactOwner = z.infer<typeof contactOwnerSchema>

/** 連絡の手段。メールアドレス、電話番号、住所のどれか一つ。種類は最初の版から変えない。 */
export const contactChannelSchema = z.discriminatedUnion("type", [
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
])
export type ContactChannel = z.infer<typeof contactChannelSchema>

/** 同意と拒否の根拠の種類。申込みの画面、書面、メール、口頭、名刺、その他。 */
export const MARKETING_EVIDENCE_KINDS = [
  "form",
  "document",
  "email",
  "verbal",
  "business_card",
  "other",
] as const

const marketingEvent = z.strictObject({
  on: date,
  evidence: z.strictObject({
    kind: z.enum(MARKETING_EVIDENCE_KINDS),
    reference: z.string().trim().min(1).max(200).nullable(),
  }),
})

/**
 * 宣伝のメールの同意と拒否。それぞれ最後に受けた日と根拠を持つ。同意の後に拒否を受けたら拒否を、拒否の後に改めて
 * 同意を受けたら同意を新しい日で記録する。一度記録した同意と拒否は消さず、日を前に戻さない。
 */
export const marketingEmailSchema = z.strictObject({
  consent: marketingEvent.nullable(),
  refusal: marketingEvent.nullable(),
})
export type MarketingEmail = z.infer<typeof marketingEmailSchema>

/** 連絡先の用途。代表や一般の窓口（general）、業務の連絡（work）、請求と支払（billing）、送付（shipping）。 */
export const CONTACT_PURPOSES = ["general", "work", "billing", "shipping"] as const

/** 有効期間の形と、宣伝のメールの同意をメールアドレスだけが持つことを確かめる。 */
export function isConsistentContact(value: {
  channel: ContactChannel
  valid_from: string | null
  valid_until: string | null
  marketing_email: MarketingEmail | null
}) {
  return (
    (value.valid_from === null ||
      value.valid_until === null ||
      value.valid_from < value.valid_until) &&
    (value.marketing_email === null || value.channel.type === "email")
  )
}

/**
 * 連絡先の一件。持ち主、手段、用途、有効期間（開始日を含み終了日を含まない。null は確かめていない端）、宣伝のメールの
 * 同意と拒否を持つ。同じアドレスや番号の一致で人物を統合しない。誤って記録した連絡先は取消（voided）にし、版を
 * 足さない。
 */
export const contactCommandSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    owner: contactOwnerSchema,
    channel: contactChannelSchema,
    purpose: z.enum(CONTACT_PURPOSES),
    valid_from: date.nullable(),
    valid_until: date.nullable(),
    marketing_email: marketingEmailSchema.nullable(),
    status: z.enum(["active", "voided"]),
    reason,
  })
  .refine(isConsistentContact, "inconsistent contact")
export type ContactCommand = z.infer<typeof contactCommandSchema>
