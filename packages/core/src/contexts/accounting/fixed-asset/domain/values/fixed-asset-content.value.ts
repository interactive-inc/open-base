import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"
import { sameJson } from "@open-base/core/lib/utils"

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
  acquisition_fiscal_year?: { starts_on: string; ends_on: string } | undefined
  non_core_lending?: true | undefined
}>

/** 資産の内容。登録で決め、訂正は内容を変えた新しい版にする。 */
export class FixedAssetContentValue {
  /** 償却の計算が依る項目。変えると承認が要る。 */
  private static readonly BASIS_KEYS = [
    "acquisition_fiscal_year",
    "acquired_on",
    "service_started_on",
    "acquisition_cost_yen",
    "method",
    "useful_life_years",
    "opening",
    "non_core_lending",
    "equipment",
  ] as const

  /** 償却を記録した後は変えない項目。過去の記録がこの値で計算されている。 */
  private static readonly RECORDED_KEYS = [
    "acquisition_fiscal_year",
    "acquired_on",
    "service_started_on",
    "method",
    "opening",
  ] as const

  readonly name
  readonly category
  readonly acquisition_fiscal_year
  readonly acquired_on
  readonly service_started_on
  readonly acquisition_cost_yen
  readonly method
  readonly useful_life_years
  readonly property_tax_class
  readonly equipment
  readonly organization_unit_id
  readonly location
  readonly opening
  readonly non_core_lending

  constructor(props: Props) {
    if (!FixedAssetContentValue.isWellFormed(props)) {
      throw new Error("invalid fixed asset content")
    }

    this.name = props.name
    this.category = props.category
    this.acquisition_fiscal_year = props.acquisition_fiscal_year
    this.acquired_on = props.acquired_on
    this.service_started_on = props.service_started_on
    this.acquisition_cost_yen = props.acquisition_cost_yen
    this.method = props.method
    this.useful_life_years = props.useful_life_years
    this.property_tax_class = props.property_tax_class
    this.equipment = props.equipment
    this.organization_unit_id = props.organization_unit_id
    this.location = props.location
    this.opening = props.opening
    this.non_core_lending = props.non_core_lending
    Object.freeze(this)
  }

  /** 供用の日は取得日より前にならず、耐用年数と期首の状態は方法に合うか。 */
  static isWellFormed(this: void, content: Props) {
    const lives = content.method === "straight_line" || content.method === "declining_balance"

    return (
      (!content.acquisition_fiscal_year ||
        FixedAssetYearValue.includesMonth(
          content.acquisition_fiscal_year,
          content.acquired_on.slice(0, 7),
        )) &&
      content.acquired_on <= content.service_started_on &&
      (content.useful_life_years !== null) === lives &&
      (content.opening === null ||
        (lives &&
          content.opening.on > content.service_started_on &&
          content.opening.on.endsWith("-01") &&
          content.opening.accumulated_yen < content.acquisition_cost_yen &&
          (content.opening.revised_base_yen === null || content.method === "declining_balance")))
    )
  }

  isSameAs(other: FixedAssetContentValue) {
    return sameJson(this, other)
  }

  /** 償却の計算が依る項目のどれかが違うか。 */
  hasOtherBasis(other: FixedAssetContentValue) {
    return FixedAssetContentValue.BASIS_KEYS.some((key) => !sameJson(this[key], other[key]))
  }

  /** 償却を記録した後は変えない項目のどれかが違うか。 */
  hasOtherRecordedTerms(other: FixedAssetContentValue) {
    return FixedAssetContentValue.RECORDED_KEYS.some((key) => !sameJson(this[key], other[key]))
  }

  /** 登録と訂正の承認の画面に出す要約。貸付けに使う資産だけ、その旨を載せる。 */
  get terms() {
    return {
      name: this.name,
      acquired_on: this.acquired_on,
      acquisition_fiscal_year: this.acquisition_fiscal_year,
      service_started_on: this.service_started_on,
      acquisition_cost_yen: this.acquisition_cost_yen,
      method: this.method,
      useful_life_years: this.useful_life_years,
      ...(this.equipment ? { equipment: this.equipment } : {}),
      ...(this.non_core_lending ? { non_core_lending: true } : {}),
    }
  }
}
