import { z } from "zod"

export type RegulationKind = z.infer<typeof RegulationChangeValue.regulationKindSchema>
export type RegulationLimit = z.infer<typeof RegulationChangeValue.regulationLimitSchema>
export type RegulationDocument = z.infer<typeof RegulationChangeValue.regulationDocumentSchema>
export type RegulationRenewal = z.infer<typeof RegulationChangeValue.regulationRenewalSchema>
type RegulationFields = z.infer<typeof RegulationChangeValue.regulationFieldsSchema>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "work_rules" | "rule" | "overtime_agreement" | "agreement"
  title: string
  body: string
  effective_from: string
  effective_until: string | null
  limits: {
    key: string
    label: string
    value: number
    unit: "minutes" | "hours" | "days" | "times"
  }[]
  documents: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  renewal: { owner_employee_id: string; notice_days: number } | null
  amendment_summary: string | null
  change:
    | { type: "drafted" }
    | { type: "established"; application_number: number }
    | { type: "cancelled" }
  reason: string
}>

export class RegulationChangeValue {
  readonly id
  readonly expected_revision
  readonly kind
  readonly title
  readonly body
  readonly effective_from
  readonly effective_until
  readonly limits
  readonly documents
  readonly renewal
  readonly amendment_summary
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = RegulationChangeValue.schema.parse(props)
    this.id = value.id
    this.expected_revision = value.expected_revision
    this.kind = value.kind
    this.title = value.title
    this.body = value.body
    this.effective_from = value.effective_from
    this.effective_until = value.effective_until
    this.limits = value.limits
    this.documents = value.documents
    this.renewal = value.renewal
    this.amendment_summary = value.amendment_summary
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly id = z.uuid().lowercase()

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  /**
   * 規程と協定の種類。就業規則（work_rules）、その他の社内規程（rule）、時間外・休日労働の協定（overtime_agreement）、
   * その他の労使協定（agreement）。最初の版から変えない。
   */
  static readonly REGULATION_KINDS = [
    "work_rules",
    "rule",
    "overtime_agreement",
    "agreement",
  ] as const

  static readonly regulationKindSchema = z.enum(RegulationChangeValue.REGULATION_KINDS)

  /** 協定の種類か。上限の値と更新の担当者は協定だけが持つ。 */
  static readonly isAgreementKind = (kind: RegulationKind) =>
    kind === "overtime_agreement" || kind === "agreement"

  /** 一つの版に置ける上限の値と原本の上限。 */
  static readonly MAX_REGULATION_LIMITS = 50

  static readonly MAX_REGULATION_DOCUMENTS = 20

  /** 本文の上限の文字数。 */
  static readonly MAX_REGULATION_BODY = 100000

  /**
   * 協定に定めた上限の値。キーは他の機能が読むときの名前で、版の中で重複させない。値は整数で、時間の端数は分で書く。
   * 法定の上限と照らした判定はしない。
   */
  static readonly regulationLimitSchema = z.strictObject({
    key: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
    label: z.string().trim().min(1).max(200),
    value: z.number().int().nonnegative().max(1000000),
    unit: z.enum(["minutes", "hours", "days", "times"]),
  })

  /** 原本の添付。Systemの添付の内容のハッシュと名前で版に固定する。 */
  static readonly regulationDocumentSchema = z.strictObject({
    attachment_id: z.uuid(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    file_name: z.string().min(1).max(255),
    content_type: z.string().min(1).max(255),
    byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })

  /** 協定の更新の担当者。有効期間の終わりの何日前から知らせるかを持つ。担当者はCompanyの従業員。 */
  static readonly regulationRenewalSchema = z.strictObject({
    owner_employee_id: RegulationChangeValue.id,
    notice_days: z.number().int().min(0).max(365),
  })

  /** 申請番号。Systemの申請と判断の番号で、承認を受けた申請だけを確定に使う。 */
  static readonly regulationApplicationNumberSchema = z.number().int().positive().max(2147483647)

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({
      type: z.literal("established"),
      application_number: RegulationChangeValue.regulationApplicationNumberSchema,
    }),
    z.strictObject({ type: z.literal("cancelled") }),
  ])

  static readonly regulationFieldsSchema = z.strictObject({
    id: RegulationChangeValue.id,
    expected_revision: z.number().int().min(0).max(2147483646),
    kind: RegulationChangeValue.regulationKindSchema,
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(RegulationChangeValue.MAX_REGULATION_BODY),
    /** 施行日。協定では有効期間の始まり。 */
    effective_from: RegulationChangeValue.date,
    /** 終了日。この日まで有効で、無ければ次の版の施行日まで続く。時間外・休日労働の協定では必須。 */
    effective_until: RegulationChangeValue.date.nullable(),
    limits: z
      .array(RegulationChangeValue.regulationLimitSchema)
      .max(RegulationChangeValue.MAX_REGULATION_LIMITS),
    documents: z
      .array(RegulationChangeValue.regulationDocumentSchema)
      .max(RegulationChangeValue.MAX_REGULATION_DOCUMENTS),
    renewal: RegulationChangeValue.regulationRenewalSchema.nullable(),
    /** 改定の要点。確定した版のある規程の下書きで必須にし、最初の版では持たない。 */
    amendment_summary: z.string().trim().min(1).max(2000).nullable(),
    change: RegulationChangeValue.change,
    reason: z.string().trim().min(1).max(1000),
  })

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `RegulationEntity` が持つ。 */
  static isWellFormedRegulation(this: void, value: RegulationFields) {
    const keys = value.limits.map((limit) => limit.key)
    const documents = value.documents.map((document) => document.attachment_id)
    const agreement = RegulationChangeValue.isAgreementKind(value.kind)
    return (
      (value.effective_until === null || value.effective_from <= value.effective_until) &&
      (value.kind !== "overtime_agreement" || value.effective_until !== null) &&
      (agreement || value.limits.length === 0) &&
      (value.renewal === null || (agreement && value.effective_until !== null)) &&
      new Set(keys).size === keys.length &&
      new Set(documents).size === documents.length
    )
  }

  /**
   * 規程か協定の一つの版。下書き（drafted）、承認を受けた確定（established）、一度も確定していない規程の取消
   * （cancelled）を `change` で区別する。改定は確定した規程に下書きを足し、承認を受けてから確定の版を足す。
   */
  static readonly schema = RegulationChangeValue.regulationFieldsSchema.refine(
    RegulationChangeValue.isWellFormedRegulation,
    "invalid regulation",
  )
}
