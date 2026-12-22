import { sameJson } from "@open-base/core/lib/object/same-json"
import {
  type FixedAssetMethod,
  depreciationInputRules,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/depreciation-input-rules"
import { z } from "zod"
import { fixedAssetMonthRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

export type FixedAssetContent = z.infer<typeof FixedAssetChangeValue.contentSchema>
export type FixedAssetDisposal = z.infer<typeof FixedAssetChangeValue.disposalSchema>
export type FixedAssetChange = FixedAssetFields["change"]
type FixedAssetFields = z.infer<typeof FixedAssetChangeValue.fieldsSchema>
type Props = Readonly<{
  name: string
  category: string
  acquired_on: string
  service_started_on: string
  acquisition_cost_yen: number
  method: "straight_line" | "declining_balance" | "lump_sum" | "immediate" | "immediate_sme"
  useful_life_years: number | null
  property_tax_class:
    | "structure"
    | "machinery"
    | "vessel"
    | "aircraft"
    | "vehicle"
    | "tools_furniture"
    | null
  organization_unit_id: string | null
  location: { municipality: string; detail: string | null }
  opening: { on: string; accumulated_yen: number; revised_base_yen: number | null } | null
  id: string
  expected_revision: number
  correction: {
    name: string
    category: string
    acquired_on: string
    service_started_on: string
    acquisition_cost_yen: number
    method: "straight_line" | "declining_balance" | "lump_sum" | "immediate" | "immediate_sme"
    useful_life_years: number | null
    property_tax_class:
      | "structure"
      | "machinery"
      | "vessel"
      | "aircraft"
      | "vehicle"
      | "tools_furniture"
      | null
    organization_unit_id: string | null
    location: { municipality: string; detail: string | null }
    opening: { on: string; accumulated_yen: number; revised_base_yen: number | null } | null
    non_core_lending?: true | undefined
  } | null
  disposal: {
    kind: "disposed" | "sold"
    on: string
    fiscal_year: { starts_on: string; ends_on: string }
    proceeds_yen: number
    reason: string
  } | null
  change:
    | { type: "drafted" }
    | { type: "registered"; application_number: number | null }
    | { type: "correction_requested" }
    | { type: "corrected"; application_number: number | null }
    | { type: "disposal_requested" }
    | { type: "disposed"; application_number: number }
    | { type: "withdrawn" }
  reason: string
  non_core_lending?: true | undefined
}>

export class FixedAssetChangeValue {
  readonly name
  readonly category
  readonly acquired_on
  readonly service_started_on
  readonly acquisition_cost_yen
  readonly method
  readonly useful_life_years
  readonly property_tax_class
  readonly organization_unit_id
  readonly location
  readonly opening
  readonly id
  readonly expected_revision
  readonly correction
  readonly disposal
  readonly change
  readonly reason
  declare readonly non_core_lending?: Props["non_core_lending"]

  constructor(props: Props) {
    const fields = FixedAssetChangeValue.schema.parse(props)
    this.name = fields.name
    this.category = fields.category
    this.acquired_on = fields.acquired_on
    this.service_started_on = fields.service_started_on
    this.acquisition_cost_yen = fields.acquisition_cost_yen
    this.method = fields.method
    this.useful_life_years = fields.useful_life_years
    this.property_tax_class = fields.property_tax_class
    this.organization_unit_id = fields.organization_unit_id
    this.location = fields.location
    this.opening = fields.opening
    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.correction = fields.correction
    this.disposal = fields.disposal
    this.change = fields.change
    this.reason = fields.reason
    if (fields.non_core_lending !== undefined) this.non_core_lending = fields.non_core_lending
    Object.freeze(this)
  }

  private static readonly id = z.uuid().lowercase()
  private static readonly date = z.iso.date()
  private static readonly text = (max: number) => z.string().trim().min(1).max(max)

  /** 円の整数。浮動小数点の端数を持たない。 */
  static readonly yenSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

  /** 申請番号。Systemの申請と判断の番号で、承認を受けた申請だけを使う。 */
  static readonly applicationNumberSchema = z.number().int().positive().max(2147483647)

  /** 耐用年数で償却し、帳簿価額に備忘価額を残す方法。 */
  static readonly usesUsefulLife = (method: FixedAssetMethod) =>
    method === "straight_line" || method === "declining_balance"

  /**
   * 償却資産の申告での資産の種類。構築物、機械及び装置、船舶、航空機、車両及び運搬具、工具器具備品。
   * 建物、土地、無形の資産、自動車税の対象の車両など申告の対象でない資産は null にする。判断は導入先が行う。
   */
  static readonly PROPERTY_TAX_CLASSES = [
    "structure",
    "machinery",
    "vessel",
    "aircraft",
    "vehicle",
    "tools_furniture",
  ] as const

  /** 事業年度。仕訳と帳簿の年度と同じく、月の初日に始まり月の末日に終わる1か月から12か月。 */
  static readonly fiscalYearSchema = z
    .strictObject({ starts_on: FixedAssetChangeValue.date, ends_on: FixedAssetChangeValue.date })
    .refine((year) => fixedAssetMonthRules.fiscalYearRange(year) !== null, "invalid fiscal year")

  /**
   * 他の台帳から移した資産の期首の状態。`on` はこの台帳で最初に償却を記録する事業年度の初日、
   * `accumulated_yen` はその日までの償却累計額、`revised_base_yen` は200%定率法で改定償却率に
   * 切り替えた資産の改定取得価額。
   */
  static readonly openingSchema = z.strictObject({
    on: FixedAssetChangeValue.date,
    accumulated_yen: FixedAssetChangeValue.yenSchema,
    revised_base_yen: FixedAssetChangeValue.yenSchema.positive().nullable(),
  })

  /** 資産の内容。訂正は内容を変えた新しい版にする。 */
  static readonly contentSchema = z.strictObject({
    name: FixedAssetChangeValue.text(200),
    category: FixedAssetChangeValue.text(100),
    acquired_on: FixedAssetChangeValue.date,
    service_started_on: FixedAssetChangeValue.date,
    acquisition_cost_yen: FixedAssetChangeValue.yenSchema.positive(),
    method: z.enum(depreciationInputRules.FIXED_ASSET_METHODS),
    /** 導入先が判定した耐用年数。定額法と200%定率法だけが持つ。 */
    useful_life_years: z.number().int().min(2).max(100).nullable(),
    property_tax_class: z.enum(FixedAssetChangeValue.PROPERTY_TAX_CLASSES).nullable(),
    /** Companyの組織の単位。登録と訂正の時に今日あることを確かめる。 */
    organization_unit_id: FixedAssetChangeValue.id.nullable(),
    /** 所在の市町村と、その中の場所。償却資産の申告は市町村ごとに分ける。 */
    location: z.strictObject({
      municipality: FixedAssetChangeValue.text(100),
      detail: FixedAssetChangeValue.text(200).nullable(),
    }),
    opening: FixedAssetChangeValue.openingSchema.nullable(),
    /**
     * 貸付け（主要な事業として行われるものを除く。）の用に供した資産。2022年4月1日以後に取得したものは、
     * 少額の資産、一括償却資産、中小企業者等の特例から外れる。あたるかは導入先が判断し、あたらなければ省く。
     */
    non_core_lending: z.literal(true).optional(),
  })

  /** 内容の中で償却の計算が依る項目。変えると承認と償却の記録の確認が要る。 */
  static readonly BASIS_KEYS = [
    "acquired_on",
    "service_started_on",
    "acquisition_cost_yen",
    "method",
    "useful_life_years",
    "opening",
    "non_core_lending",
  ] as const satisfies readonly (keyof FixedAssetContent)[]

  /** 償却を記録した後は変えない項目。過去の記録がこの値で計算されている。 */
  static readonly FIXED_AFTER_DEPRECIATION_KEYS = [
    "acquired_on",
    "service_started_on",
    "method",
    "opening",
  ] as const satisfies readonly (keyof FixedAssetContent)[]

  /** 除却（disposed）か売却（sold）。日付、売却額、理由と、償却を締める事業年度を持つ。 */
  static readonly disposalSchema = z.strictObject({
    kind: z.enum(["disposed", "sold"]),
    on: FixedAssetChangeValue.date,
    fiscal_year: FixedAssetChangeValue.fiscalYearSchema,
    proceeds_yen: FixedAssetChangeValue.yenSchema,
    reason: FixedAssetChangeValue.text(1000),
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({
      type: z.literal("registered"),
      application_number: FixedAssetChangeValue.applicationNumberSchema.nullable(),
    }),
    z.strictObject({ type: z.literal("correction_requested") }),
    z.strictObject({
      type: z.literal("corrected"),
      application_number: FixedAssetChangeValue.applicationNumberSchema.nullable(),
    }),
    z.strictObject({ type: z.literal("disposal_requested") }),
    z.strictObject({
      type: z.literal("disposed"),
      application_number: FixedAssetChangeValue.applicationNumberSchema,
    }),
    z.strictObject({ type: z.literal("withdrawn") }),
  ])

  static readonly fieldsSchema = FixedAssetChangeValue.contentSchema.extend({
    id: FixedAssetChangeValue.id,
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 承認を待つ訂正の内容。訂正の申請の版だけが持つ。 */
    correction: FixedAssetChangeValue.contentSchema.nullable(),
    /** 除却と売却の内容。申請の版と記録の版が持つ。 */
    disposal: FixedAssetChangeValue.disposalSchema.nullable(),
    change: FixedAssetChangeValue.change,
    reason: FixedAssetChangeValue.text(1000),
  })

  /** 内容の中で成り立つ規則。供用の日は取得日より前にならず、耐用年数と期首の状態は方法に合う。 */
  static isWellFormedContent(this: void, value: FixedAssetContent) {
    const opening = value.opening
    const lives = FixedAssetChangeValue.usesUsefulLife(value.method)
    return (
      value.acquired_on <= value.service_started_on &&
      (value.useful_life_years !== null) === lives &&
      (opening === null ||
        (lives &&
          opening.on > value.service_started_on &&
          opening.on.endsWith("-01") &&
          opening.accumulated_yen < value.acquisition_cost_yen &&
          (opening.revised_base_yen === null || value.method === "declining_balance")))
    )
  }

  private static readonly CARRIES = {
    drafted: "none",
    registered: "none",
    correction_requested: "correction",
    corrected: "none",
    disposal_requested: "disposal",
    disposed: "disposal",
    withdrawn: "none",
  } as const

  /** 版の変更が持つ訂正と除却の内容が揃い、除却の日が供用の日より後で事業年度に入るか。 */
  static isWellFormed(this: void, value: FixedAssetFields) {
    const carries = FixedAssetChangeValue.CARRIES[value.change.type]
    const disposal = value.disposal
    const correction = value.correction
    return (
      FixedAssetChangeValue.isWellFormedContent(value) &&
      (correction === null || FixedAssetChangeValue.isWellFormedContent(correction)) &&
      (correction !== null) === (carries === "correction") &&
      (disposal !== null) === (carries === "disposal") &&
      (disposal === null ||
        (disposal.on >= value.service_started_on &&
          fixedAssetMonthRules.inFiscalYear(disposal.fiscal_year, disposal.on)))
    )
  }

  /**
   * 固定資産の一つの版。登録の下書き（drafted）、登録（registered）、訂正の申請（correction_requested）と
   * 訂正（corrected）、除却と売却の申請（disposal_requested）と記録（disposed）、申請の取り下げ（withdrawn）を
   * `change` で区別する。承認の要る登録と訂正、すべての除却と売却は申請の版を足し、本人以外の承認を受けてから
   * 記録の版を足す。
   */
  static readonly schema = FixedAssetChangeValue.fieldsSchema.refine(
    FixedAssetChangeValue.isWellFormed,
    "invalid fixed asset",
  )

  /** 内容だけを取り出す。 */
  static contentOf(value: FixedAssetContent): FixedAssetContent {
    return FixedAssetChangeValue.contentSchema.parse(
      Object.fromEntries(
        Object.keys(FixedAssetChangeValue.contentSchema.shape).map((key) => [
          key,
          Reflect.get(value, key),
        ]),
      ),
    )
  }

  static readonly sameContent = (left: FixedAssetContent, right: FixedAssetContent) =>
    sameJson(FixedAssetChangeValue.contentOf(left), FixedAssetChangeValue.contentOf(right))

  /** 指定した項目のどれかが違うか。 */
  static readonly differs = (
    left: FixedAssetContent,
    right: FixedAssetContent,
    keys: readonly (keyof FixedAssetContent)[],
  ) => keys.some((key) => !sameJson(left[key], right[key]))
}
