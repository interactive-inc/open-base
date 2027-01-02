import { z } from "zod"
import { FixedAssetContentValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-content.value"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"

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
  equipment?: { id: string; revision: number } | undefined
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
    equipment?: { id: string; revision: number } | undefined
    location: { municipality: string; detail: string | null }
    opening: { on: string; accumulated_yen: number; revised_base_yen: number | null } | null
    acquisition_fiscal_year?: { starts_on: string; ends_on: string } | undefined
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
  acquisition_fiscal_year?: { starts_on: string; ends_on: string } | undefined
  non_core_lending?: true | undefined
}>

/**
 * 固定資産の一つの版。登録の下書き（drafted）、登録（registered）、訂正の申請（correction_requested）と
 * 訂正（corrected）、除却と売却の申請（disposal_requested）と記録（disposed）、申請の取り下げ（withdrawn）を
 * `change` で区別する。承認の要る登録と訂正、すべての除却と売却は申請の版を足し、本人以外の承認を受けてから
 * 記録の版を足す。
 */
export class FixedAssetChangeValue {
  private static readonly id = z.uuid().lowercase()
  private static readonly date = z.iso.date()
  private static readonly text = (max: number) => z.string().trim().min(1).max(max)

  /** 円の整数。浮動小数点の端数を持たない。 */
  private static readonly yen = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

  /** Systemの申請と判断の番号。承認を受けた申請だけを使う。 */
  private static readonly applicationNumber = z.number().int().positive().max(2147483647)

  /**
   * 他の台帳から移した資産の期首の状態。`on` はこの台帳で最初に償却を記録する事業年度の初日、
   * `accumulated_yen` はその日までの償却累計額、`revised_base_yen` は200%定率法で改定償却率に
   * 切り替えた資産の改定取得価額。
   */
  private static readonly opening = z.strictObject({
    on: FixedAssetChangeValue.date,
    accumulated_yen: FixedAssetChangeValue.yen,
    revised_base_yen: FixedAssetChangeValue.yen.positive().nullable(),
  })

  /** 資産の内容。 */
  private static readonly content = z.strictObject({
    name: FixedAssetChangeValue.text(200),
    category: FixedAssetChangeValue.text(100),
    acquired_on: FixedAssetChangeValue.date,
    service_started_on: FixedAssetChangeValue.date,
    acquisition_cost_yen: FixedAssetChangeValue.yen.positive(),
    /**
     * 償却の方法と税務上の処理の区分。定額法、200%定率法、3年で均等に損金にする一括償却資産（lump_sum）、
     * 一度に損金にする少額の資産（immediate）、中小企業者等の特例（immediate_sme）。どれを使うかは導入先が
     * 判断する。
     */
    method: z.enum([
      "straight_line",
      "declining_balance",
      "lump_sum",
      "immediate",
      "immediate_sme",
    ]),
    /** 導入先が判定した耐用年数。定額法と200%定率法だけが持つ。 */
    useful_life_years: z.number().int().min(2).max(100).nullable(),
    /**
     * 償却資産の申告での資産の種類。建物、土地、無形の資産、自動車税の対象の車両など、申告の対象でない資産は
     * null にする。判断は導入先が行う。
     */
    property_tax_class: z
      .enum(["structure", "machinery", "vessel", "aircraft", "vehicle", "tools_furniture"])
      .nullable(),
    /** Companyの組織の単位。登録と訂正の時に今日あることを確かめる。 */
    organization_unit_id: FixedAssetChangeValue.id.nullable(),
    equipment: z
      .strictObject({
        id: FixedAssetChangeValue.id,
        revision: z.number().int().positive().max(2147483647),
      })
      .optional(),
    /** 所在の市町村と、その中の場所。償却資産の申告は市町村ごとに分ける。 */
    location: z.strictObject({
      municipality: FixedAssetChangeValue.text(100),
      detail: FixedAssetChangeValue.text(200).nullable(),
    }),
    opening: FixedAssetChangeValue.opening.nullable(),
    /**
     * 貸付け（主要な事業として行われるものを除く。）の用に供した資産。2022年4月1日以後に取得したものは、
     * 少額の資産、一括償却資産、中小企業者等の特例から外れる。あたるかは導入先が判断し、あたらなければ省く。
     */
    acquisition_fiscal_year: z
      .strictObject({ starts_on: FixedAssetChangeValue.date, ends_on: FixedAssetChangeValue.date })
      .optional(),
    non_core_lending: z.literal(true).optional(),
  })

  /** 除却（disposed）か売却（sold）。日付、売却額、理由と、償却を締める事業年度を持つ。 */
  private static readonly disposal = z.strictObject({
    kind: z.enum(["disposed", "sold"]),
    on: FixedAssetChangeValue.date,
    fiscal_year: z
      .strictObject({ starts_on: FixedAssetChangeValue.date, ends_on: FixedAssetChangeValue.date })
      .refine((year) => FixedAssetYearValue.isFiscalYear(year), "invalid fiscal year"),
    proceeds_yen: FixedAssetChangeValue.yen,
    reason: FixedAssetChangeValue.text(1000),
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({
      type: z.literal("registered"),
      application_number: FixedAssetChangeValue.applicationNumber.nullable(),
    }),
    z.strictObject({ type: z.literal("correction_requested") }),
    z.strictObject({
      type: z.literal("corrected"),
      application_number: FixedAssetChangeValue.applicationNumber.nullable(),
    }),
    z.strictObject({ type: z.literal("disposal_requested") }),
    z.strictObject({
      type: z.literal("disposed"),
      application_number: FixedAssetChangeValue.applicationNumber,
    }),
    z.strictObject({ type: z.literal("withdrawn") }),
  ])

  private static readonly CARRIES = {
    drafted: "none",
    registered: "none",
    correction_requested: "correction",
    corrected: "none",
    disposal_requested: "disposal",
    disposed: "disposal",
    withdrawn: "none",
  } as const

  private static readonly schema = FixedAssetChangeValue.content
    .extend({
      id: FixedAssetChangeValue.id,
      expected_revision: z.number().int().min(0).max(2147483646),
      /** 承認を待つ訂正の内容。訂正の申請の版だけが持つ。 */
      correction: FixedAssetChangeValue.content.nullable(),
      /** 除却と売却の内容。申請の版と記録の版が持つ。 */
      disposal: FixedAssetChangeValue.disposal.nullable(),
      change: FixedAssetChangeValue.change,
      reason: FixedAssetChangeValue.text(1000),
    })
    .refine((value) => FixedAssetChangeValue.isWellFormed(value), "invalid fixed asset")

  readonly name
  readonly category
  readonly acquired_on
  readonly service_started_on
  readonly acquisition_cost_yen
  readonly method
  readonly useful_life_years
  readonly property_tax_class
  declare readonly equipment?: Props["equipment"]
  readonly organization_unit_id
  readonly location
  readonly opening
  readonly id
  readonly expected_revision
  readonly correction
  readonly disposal
  readonly change
  readonly reason
  declare readonly acquisition_fiscal_year?: Props["acquisition_fiscal_year"]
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

    if (fields.equipment) {
      this.equipment = fields.equipment
    }

    this.organization_unit_id = fields.organization_unit_id
    this.location = fields.location
    this.opening = fields.opening
    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.correction = fields.correction
    this.disposal = fields.disposal
    this.change = fields.change
    this.reason = fields.reason

    if (fields.acquisition_fiscal_year) {
      this.acquisition_fiscal_year = fields.acquisition_fiscal_year
    }

    if (fields.non_core_lending !== undefined) {
      this.non_core_lending = fields.non_core_lending
    }

    Object.freeze(this)
  }

  /** 版の変更が持つ訂正と除却の内容が揃い、除却の日が供用の日より後で事業年度に入るか。 */
  static isWellFormed(this: void, value: Props) {
    const carries = FixedAssetChangeValue.CARRIES[value.change.type]

    return (
      FixedAssetContentValue.isWellFormed(value) &&
      (value.correction === null || FixedAssetContentValue.isWellFormed(value.correction)) &&
      (value.correction !== null) === (carries === "correction") &&
      (value.disposal !== null) === (carries === "disposal") &&
      (value.disposal === null ||
        (value.disposal.on >= value.service_started_on &&
          value.disposal.fiscal_year.starts_on <= value.disposal.on &&
          value.disposal.on <= value.disposal.fiscal_year.ends_on))
    )
  }

  /** この版の資産の内容。 */
  get content() {
    return new FixedAssetContentValue(this)
  }

  /** 承認を待つ訂正の内容。訂正の申請の版でなければ null。 */
  get correctedContent() {
    return this.correction && new FixedAssetContentValue(this.correction)
  }
}
