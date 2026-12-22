import { z } from "zod"

export type TargetScope =
  | { kind: "company" }
  | { kind: "organization"; organization_id: string }
  | { kind: "employee"; employee_id: string }
export type TargetVisibility = { viewer_ids: string[] }
type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  scope:
    | { kind: "company" }
    | { kind: "organization"; organization_id: string }
    | { kind: "employee"; employee_id: string }
  starts_on: string
  ends_on: string
  amount_yen: number
  owner_id: string
  objective: { id: string; revision: number } | null
  visibility: { viewer_ids: string[] }
  action: "register" | "amend" | "cancel"
  reason?: string | undefined
}>
export type TargetCommand = Props
export type TargetRates = { lead: number; qualified: number; negotiating: number }
export type TargetProbabilityCommand = {
  id: string
  expected_revision: number
  starts_on: string
  ends_on: string
  rates: { lead: number; qualified: number; negotiating: number }
  action: "define" | "revise"
  reason?: string | undefined
}
export type TargetSnapshotCommand = {
  id: string
  target_id: string
  target_revision: number
  reason?: string | undefined
}

export class TargetChangeValue {
  readonly id
  readonly expected_revision
  readonly title
  readonly scope
  readonly starts_on
  readonly ends_on
  readonly amount_yen
  readonly owner_id
  readonly objective
  readonly visibility
  readonly action
  readonly reason

  constructor(props: Props) {
    const value = TargetChangeValue.schema.parse(props)
    this.id = value.id
    this.expected_revision = value.expected_revision
    this.title = value.title
    this.scope = value.scope
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.amount_yen = value.amount_yen
    this.owner_id = value.owner_id
    this.objective = value.objective
    this.visibility = value.visibility
    this.action = value.action
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")
  private static readonly id = z.uuid().lowercase()
  private static readonly revision = z.number().int().min(1).max(2147483647)
  private static readonly expectedRevision = z.number().int().min(0).max(2147483646)
  /** 理由。省ける。書いたときは版に残す。 */
  private static readonly reason = z.string().trim().min(1).max(1000).optional()
  private static readonly unique = (values: readonly string[]) =>
    new Set(values).size === values.length

  /** 一つの目標に指定できる閲覧者の上限。 */
  static readonly MAX_TARGET_VIEWERS = 50
  /** 見通しに数える商談と受注の、それぞれの上限。超えると見通しを出さない。 */
  static readonly MAX_TARGET_SOURCES = 500

  /** 円の整数。浮動小数点の端数を持たない。 */
  static readonly yenSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

  /** 確度を掛ける商談の段階。失注と取消は数えない。 */
  static readonly FORECAST_STAGES = ["lead", "qualified", "negotiating"] as const

  /**
   * 目標の対象。会社全体、組織、担当者の従業員のどれか。登録した後は変えない。組織と担当者は Company の公開操作で
   * 今日の状態を確かめる。
   */
  static readonly scopeSchema = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("company") }),
    z.strictObject({ kind: z.literal("organization"), organization_id: TargetChangeValue.id }),
    z.strictObject({ kind: z.literal("employee"), employee_id: TargetChangeValue.id }),
  ])

  /** 結び付ける会社目標の版。目標の公開操作で、保存と同じバッチで閲覧できる有効な目標かを確かめる。 */
  static readonly objectiveSchema = z.strictObject({
    id: TargetChangeValue.id,
    revision: TargetChangeValue.revision,
  })

  /** 閲覧の範囲。登録した人、責任者、担当者の目標の本人は常に閲覧できる。既定は明示の閲覧者が無い、最も狭い範囲。 */
  static readonly visibilitySchema = z.strictObject({
    viewer_ids: z
      .array(TargetChangeValue.id)
      .max(TargetChangeValue.MAX_TARGET_VIEWERS)
      .refine(TargetChangeValue.unique, "duplicate viewer"),
  })

  static readonly fieldsSchema = z.strictObject({
    id: TargetChangeValue.id,
    expected_revision: TargetChangeValue.expectedRevision,
    title: z.string().trim().min(1).max(200),
    scope: TargetChangeValue.scopeSchema,
    /** 期間の始まりの日と終わりの日。どちらの日も含む。登録した後は変えない。 */
    starts_on: TargetChangeValue.date,
    ends_on: TargetChangeValue.date,
    /** 期間の受注額の目標。円の整数。 */
    amount_yen: TargetChangeValue.yenSchema,
    /** 責任者の従業員。 */
    owner_id: TargetChangeValue.id,
    objective: TargetChangeValue.objectiveSchema.nullable().default(null),
    visibility: TargetChangeValue.visibilitySchema.default({ viewer_ids: [] }),
    action: z.enum(["register", "amend", "cancel"]),
    reason: TargetChangeValue.reason,
  })

  static readonly isWellFormed = (value: Props) => value.starts_on <= value.ends_on

  /** 営業目標の一つの版。登録、変更、取消を `action` で区別する。 */
  static readonly schema = TargetChangeValue.fieldsSchema.refine(
    TargetChangeValue.isWellFormed,
    "invalid target",
  )

  /** 段階ごとの確度。0から100の整数の百分率。 */
  private static readonly rate = z.number().int().min(0).max(100)
  static readonly ratesSchema = z.strictObject({
    lead: TargetChangeValue.rate,
    qualified: TargetChangeValue.rate,
    negotiating: TargetChangeValue.rate,
  })

  /**
   * 期間の確度の一つの版。期間は一つの確度に一つで、登録した後は変えない。見通しは目標と同じ期間の確度の最新の版を使う。
   */
  static readonly probabilityCommandSchema = z
    .strictObject({
      id: TargetChangeValue.id,
      expected_revision: TargetChangeValue.expectedRevision,
      starts_on: TargetChangeValue.date,
      ends_on: TargetChangeValue.date,
      rates: TargetChangeValue.ratesSchema,
      action: z.enum(["define", "revise"]),
      reason: TargetChangeValue.reason,
    })
    .refine((value) => value.starts_on <= value.ends_on, "invalid period")

  /** 見込みの写しを取る指示。写す目標の最新の版を指定し、古い版を前提にした写しは競合として拒否する。 */
  static readonly snapshotCommandSchema = z.strictObject({
    id: TargetChangeValue.id,
    target_id: TargetChangeValue.id,
    target_revision: TargetChangeValue.revision,
    reason: TargetChangeValue.reason,
  })
}
