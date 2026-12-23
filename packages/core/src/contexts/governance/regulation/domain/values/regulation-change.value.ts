import { z } from "zod"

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

/** 一つの版の中で成り立つ規則を確かめるときに見る内容。 */
type Content = Readonly<{
  kind: string
  effective_from: string
  effective_until: string | null
  limits: ReadonlyArray<Readonly<{ key: string }>>
  documents: ReadonlyArray<Readonly<{ attachment_id: string }>>
  renewal: object | null
}>

/**
 * 規程か協定の一つの版。下書き（drafted）、承認を受けた確定（established）、一度も確定していない規程の取消
 * （cancelled）を `change` で区別する。改定は確定した規程に下書きを足し、承認を受けてから確定の版を足す。
 */
export class RegulationChangeValue {
  /** 一度に紐付ける原本の上限。添付の確認は一度に10件までを扱う。 */
  private static readonly MAX_ADDED_DOCUMENTS = 10

  private static readonly idSchema = z.uuid().lowercase()

  private static readonly dateSchema = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  /**
   * 協定に定めた上限の値。キーは他の機能が読むときの名前で、版の中で重複させない。値は整数で、時間の端数は分で書く。
   * 法定の上限と照らした判定はしない。
   */
  private static readonly limitSchema = z.strictObject({
    key: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
    label: z.string().trim().min(1).max(200),
    value: z.number().int().nonnegative().max(1000000),
    unit: z.enum(["minutes", "hours", "days", "times"]),
  })

  /** 原本の添付。Systemの添付の内容のハッシュと名前で版に固定する。 */
  private static readonly documentSchema = z.strictObject({
    attachment_id: z.uuid(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    file_name: z.string().min(1).max(255),
    content_type: z.string().min(1).max(255),
    byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })

  /** 協定の更新の担当者。有効期間の終わりの何日前から知らせるかを持つ。担当者はCompanyの従業員。 */
  private static readonly renewalSchema = z.strictObject({
    owner_employee_id: RegulationChangeValue.idSchema,
    notice_days: z.number().int().min(0).max(365),
  })

  private static readonly changeSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({
      type: z.literal("established"),
      /** Systemの申請と判断の番号で、承認を受けた申請だけを確定に使う。 */
      application_number: z.number().int().positive().max(2147483647),
    }),
    z.strictObject({ type: z.literal("cancelled") }),
  ])

  private static readonly schema = z
    .strictObject({
      id: RegulationChangeValue.idSchema,
      expected_revision: z.number().int().min(0).max(2147483646),
      /**
       * 規程と協定の種類。就業規則（work_rules）、その他の社内規程（rule）、時間外・休日労働の協定（overtime_agreement）、
       * その他の労使協定（agreement）。最初の版から変えない。
       */
      kind: z.enum(["work_rules", "rule", "overtime_agreement", "agreement"]),
      title: z.string().trim().min(1).max(200),
      body: z.string().trim().min(1).max(100000),
      /** 施行日。協定では有効期間の始まり。 */
      effective_from: RegulationChangeValue.dateSchema,
      /** 終了日。この日まで有効で、無ければ次の版の施行日まで続く。時間外・休日労働の協定では必須。 */
      effective_until: RegulationChangeValue.dateSchema.nullable(),
      limits: z.array(RegulationChangeValue.limitSchema).max(50),
      documents: z.array(RegulationChangeValue.documentSchema).max(20),
      renewal: RegulationChangeValue.renewalSchema.nullable(),
      /** 改定の要点。確定した版のある規程の下書きで必須にし、最初の版では持たない。 */
      amendment_summary: z.string().trim().min(1).max(2000).nullable(),
      change: RegulationChangeValue.changeSchema,
      reason: z.string().trim().min(1).max(1000),
    })
    .refine(RegulationChangeValue.isWellFormed, "invalid regulation")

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

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `RegulationEntity` が持つ。入口も同じ規則で断る。 */
  static isWellFormed(this: void, props: Content) {
    const keys = props.limits.map((limit) => limit.key)
    const documents = props.documents.map((document) => document.attachment_id)
    // 上限の値と更新の担当者は協定だけが持つ。
    const agreement = props.kind === "overtime_agreement" || props.kind === "agreement"

    return (
      (props.effective_until === null || props.effective_from <= props.effective_until) &&
      (props.kind !== "overtime_agreement" || props.effective_until !== null) &&
      (agreement || props.limits.length === 0) &&
      (props.renewal === null || (agreement && props.effective_until !== null)) &&
      new Set(keys).size === keys.length &&
      new Set(documents).size === documents.length
    )
  }

  get revision() {
    return this.expected_revision + 1
  }

  /** 前の版と、施行の条件も原本も含めて同じ内容か。確定と取消の版は下書きの内容を変えない。 */
  hasSameContent(other: RegulationChangeValue) {
    return JSON.stringify(this.content) === JSON.stringify(other.content)
  }

  /** 更新の担当者を新しく決めたか変えた下書きか。このときだけ担当者の在籍をCompanyで確かめる。 */
  changesRenewalOwner(previous: RegulationChangeValue | null) {
    return (
      this.change.type === "drafted" &&
      this.renewal !== null &&
      previous?.renewal?.owner_employee_id !== this.renewal.owner_employee_id
    )
  }

  /** 前の版に無い原本。同じ添付を別の内容で指すときと、一度に足せる数を超えるときは null。 */
  documentsAddedTo(previous: RegulationChangeValue | null) {
    const kept = new Map(
      (previous?.documents ?? []).map((document) => [document.attachment_id, document]),
    )

    const rewritten = this.documents.some((document) => {
      const prior = kept.get(document.attachment_id)

      return prior !== undefined && JSON.stringify(prior) !== JSON.stringify(document)
    })

    const added = this.documents.filter((document) => !kept.has(document.attachment_id))

    return rewritten || added.length > RegulationChangeValue.MAX_ADDED_DOCUMENTS ? null : added
  }

  private get content() {
    return [
      this.kind,
      this.title,
      this.body,
      this.effective_from,
      this.effective_until,
      this.limits,
      this.documents,
      this.renewal,
      this.amendment_summary,
    ]
  }
}
