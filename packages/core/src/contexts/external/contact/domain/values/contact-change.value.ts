import { z } from "zod"

export type ContactOwner = z.infer<typeof ContactChangeValue.contactOwnerSchema>
type ContactChannel = z.infer<typeof ContactChangeValue.contactChannelSchema>
export type MarketingEmail = z.infer<typeof ContactChangeValue.marketingEmailSchema>

type Props = Readonly<{
  id: string
  expected_revision: number
  owner:
    | { type: "person"; person_id: string }
    | { type: "affiliation"; affiliation_id: string }
    | { type: "organization"; organization_id: string }
    | { type: "department"; organization_id: string; department_id: string }
  channel:
    | { type: "email"; address: string }
    | { type: "phone"; number: string }
    | { type: "address"; country: string | null; postal_code: string | null; lines: string[] }
  purpose: "general" | "work" | "billing" | "shipping"
  valid_from: string | null
  valid_until: string | null
  marketing_email: {
    consent: {
      on: string
      evidence: {
        kind: "other" | "business_card" | "document" | "email" | "form" | "verbal"
        reference: string | null
      }
    } | null
    refusal: {
      on: string
      evidence: {
        kind: "other" | "business_card" | "document" | "email" | "form" | "verbal"
        reference: string | null
      }
    } | null
  } | null
  status: "voided" | "active"
  reason?: string | undefined
}>

export class ContactChangeValue {
  readonly id
  readonly expected_revision
  readonly owner
  readonly channel
  readonly purpose
  readonly valid_from
  readonly valid_until
  readonly marketing_email
  readonly status
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = ContactChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.owner = value.owner
    this.channel = value.channel
    this.purpose = value.purpose
    this.valid_from = value.valid_from
    this.valid_until = value.valid_until
    this.marketing_email = value.marketing_email
    this.status = value.status

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  private static readonly id = z.uuid().lowercase()

  private static readonly revision = z.number().int().min(0).max(2147483646)

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  /** 理由。省ける。書いたときは版に残す。 */
  private static readonly reason = z.string().trim().min(1).max(3000).optional()

  /** 連絡先の持ち主。社外の人物、所属、組織、組織の部署のどれか一つ。最初の版から変えない。 */
  static readonly contactOwnerSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("person"), person_id: ContactChangeValue.id }),
    z.strictObject({ type: z.literal("affiliation"), affiliation_id: ContactChangeValue.id }),
    z.strictObject({ type: z.literal("organization"), organization_id: ContactChangeValue.id }),
    z.strictObject({
      type: z.literal("department"),
      organization_id: ContactChangeValue.id,
      department_id: ContactChangeValue.id,
    }),
  ])

  /** 連絡の手段。メールアドレス、電話番号、住所のどれか一つ。種類は最初の版から変えない。 */
  static readonly contactChannelSchema = z.discriminatedUnion("type", [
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

  /** 同意と拒否の根拠の種類。申込みの画面、書面、メール、口頭、名刺、その他。 */
  static readonly MARKETING_EVIDENCE_KINDS = [
    "form",
    "document",
    "email",
    "verbal",
    "business_card",
    "other",
  ] as const

  private static readonly marketingEvent = z.strictObject({
    on: ContactChangeValue.date,
    evidence: z.strictObject({
      kind: z.enum(ContactChangeValue.MARKETING_EVIDENCE_KINDS),
      reference: z.string().trim().min(1).max(200).nullable(),
    }),
  })

  /**
   * 宣伝のメールの同意と拒否。それぞれ最後に受けた日と根拠を持つ。同意の後に拒否を受けたら拒否を、拒否の後に改めて
   * 同意を受けたら同意を新しい日で記録する。一度記録した同意と拒否は消さず、日を前に戻さない。
   */
  static readonly marketingEmailSchema = z.strictObject({
    consent: ContactChangeValue.marketingEvent.nullable(),
    refusal: ContactChangeValue.marketingEvent.nullable(),
  })

  /** 連絡先の用途。代表や一般の窓口（general）、業務の連絡（work）、請求と支払（billing）、送付（shipping）。 */
  static readonly CONTACT_PURPOSES = ["general", "work", "billing", "shipping"] as const

  /** 有効期間の形と、宣伝のメールの同意をメールアドレスだけが持つことを確かめる。 */
  static isConsistentContact(
    this: void,
    value: {
      channel: ContactChannel
      valid_from: string | null
      valid_until: string | null
      marketing_email: MarketingEmail | null
    },
  ) {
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
  static readonly schema = z
    .strictObject({
      id: ContactChangeValue.id,
      expected_revision: ContactChangeValue.revision,
      owner: ContactChangeValue.contactOwnerSchema,
      channel: ContactChangeValue.contactChannelSchema,
      purpose: z.enum(ContactChangeValue.CONTACT_PURPOSES),
      valid_from: ContactChangeValue.date.nullable(),
      valid_until: ContactChangeValue.date.nullable(),
      marketing_email: ContactChangeValue.marketingEmailSchema.nullable(),
      status: z.enum(["active", "voided"]),
      reason: ContactChangeValue.reason,
    })
    .refine(ContactChangeValue.isConsistentContact, "inconsistent contact")
}
