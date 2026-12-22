import { z } from "zod"

type AffiliationEnding = z.infer<typeof AffiliationChangeValue.affiliationEndingSchema>
export type AffiliationRoleCommand = z.infer<
  typeof AffiliationChangeValue.affiliationRoleCommandSchema
>
export type AffiliationNoteCommand = z.infer<
  typeof AffiliationChangeValue.affiliationNoteCommandSchema
>

type Props = Readonly<{
  id: string
  expected_revision: number
  person_id: string
  organization_id: string
  department_id: string | null
  title: string | null
  starts_on: string
  ends_on: string | null
  ending: { type: "left" } | { type: "transferred"; next_id: string } | { type: "unknown" } | null
  status: "voided" | "active"
  reason?: string | undefined
}>

export class AffiliationChangeValue {
  readonly id
  readonly expected_revision
  readonly person_id
  readonly organization_id
  readonly department_id
  readonly title
  readonly starts_on
  readonly ends_on
  readonly ending
  readonly status
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = AffiliationChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.person_id = value.person_id
    this.organization_id = value.organization_id
    this.department_id = value.department_id
    this.title = value.title
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.ending = value.ending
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

  /** 一人の人物について一度に読む所属の上限。期間の重なりと異動先の検査は人物の所属をすべて読む。 */
  static readonly MAX_PERSON_AFFILIATIONS = 200

  /** メモの本文の上限の文字数。 */
  static readonly MAX_AFFILIATION_NOTE_BODY = 10000

  /**
   * 所属の終わり方。退任や退職（left）、同じ人物の同じ組織の次の所属への異動（transferred）、終わり方を確かめて
   * いない終了（unknown）。終了日がある所属だけが持つ。
   */
  static readonly affiliationEndingSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("left") }),
    z.strictObject({ type: z.literal("transferred"), next_id: AffiliationChangeValue.id }),
    z.strictObject({ type: z.literal("unknown") }),
  ])

  /** 終了日が開始日より後で、終わり方が終了日と対応し、異動先が自分でないか。 */
  static isWellFormedAffiliation(
    this: void,
    value: {
      id: string
      starts_on: string
      ends_on: string | null
      ending: AffiliationEnding | null
    },
  ) {
    return (
      (value.ends_on === null || value.starts_on < value.ends_on) &&
      (value.ending === null) === (value.ends_on === null) &&
      (value.ending?.type !== "transferred" || value.ending.next_id !== value.id)
    )
  }

  /**
   * 社外の人物が、社外の組織の、任意の部署に、任意の役職でいた期間。期間は開始日を含み終了日を含まない。兼任は別の
   * 所属として持つ。人物、組織、部署は最初の版から変えず、異動は次の所属を足して終了日と終わり方で記録する。誤って
   * 記録した所属は取消（voided）にし、版を足さない。自社が把握した情報で、社内の所属とは別に持つ。
   */
  static readonly schema = z
    .strictObject({
      id: AffiliationChangeValue.id,
      expected_revision: AffiliationChangeValue.revision,
      person_id: AffiliationChangeValue.id,
      organization_id: AffiliationChangeValue.id,
      department_id: AffiliationChangeValue.id.nullable(),
      title: z.string().trim().min(1).max(200).nullable(),
      starts_on: AffiliationChangeValue.date,
      ends_on: AffiliationChangeValue.date.nullable(),
      ending: AffiliationChangeValue.affiliationEndingSchema.nullable(),
      status: z.enum(["active", "voided"]),
      reason: AffiliationChangeValue.reason,
    })
    .refine(AffiliationChangeValue.isWellFormedAffiliation, "invalid affiliation period")

  /** 相手側の決裁の流れでの役割。起案（drafter）、決裁（approver）、影響（influencer）、利用者（user）。 */
  static readonly AFFILIATION_ROLE_KINDS = ["drafter", "approver", "influencer", "user"] as const

  /** 役割を把握した根拠。名刺、本人の申告、推測、面談、文書、その他。 */
  static readonly AFFILIATION_ROLE_EVIDENCE = [
    "business_card",
    "self_reported",
    "inferred",
    "meeting",
    "document",
    "other",
  ] as const

  /**
   * 所属に付ける、相手側の決裁の流れでの役割。自社が把握した情報で、事実の正本にも社内の判断資格にもしない。根拠と
   * 確かめた日を持ち、記録した人は版を記録したアカウント（`actor_account_id`）で残す。所属と役割は最初の版から
   * 変えず、取り下げ（retracted）た役割には版を足さない。
   */
  static readonly affiliationRoleCommandSchema = z.strictObject({
    id: AffiliationChangeValue.id,
    expected_revision: AffiliationChangeValue.revision,
    affiliation_id: AffiliationChangeValue.id,
    role: z.enum(AffiliationChangeValue.AFFILIATION_ROLE_KINDS),
    evidence: z.enum(AffiliationChangeValue.AFFILIATION_ROLE_EVIDENCE),
    checked_on: AffiliationChangeValue.date,
    status: z.enum(["active", "retracted"]),
    reason: AffiliationChangeValue.reason,
  })

  /**
   * 所属へのメモ。個人情報として読める人を絞る。所属は最初の版から変えず、取り下げ（retracted）たメモには版を
   * 足さない。本文は監査に含めない。
   */
  static readonly affiliationNoteCommandSchema = z.strictObject({
    id: AffiliationChangeValue.id,
    expected_revision: AffiliationChangeValue.revision,
    affiliation_id: AffiliationChangeValue.id,
    body: z.string().trim().min(1).max(AffiliationChangeValue.MAX_AFFILIATION_NOTE_BODY),
    status: z.enum(["active", "retracted"]),
    reason: AffiliationChangeValue.reason,
  })
}
