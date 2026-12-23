import { UnprocessableError } from "@open-base/core/lib/errors"
import { z } from "zod"
import { TaxCategoryValue } from "@open-base/core/accounting/tax/domain/values/tax-category.value"
import { TaxDeductionVersionValue } from "@open-base/core/accounting/tax/domain/values/tax-deduction-version.value"
import { TaxRatioValue } from "@open-base/core/accounting/tax/domain/values/tax-ratio.value"
import { TaxUnregisteredCapValue } from "@open-base/core/accounting/tax/domain/values/tax-unregistered-cap.value"

type Props = Readonly<{
  category: TaxCategoryValue["name"]
  taxed_on: string
  inclusive_minor: number
  /** 相手の登録の有無。取引の日付で判定した結果を渡す。 */
  supplier: "registered" | "unregistered"
  /** 帳簿と、法令が求める請求書等を保存しているか。保存しない仕入は控除しない（消費税法30条7項）。 */
  records_kept: boolean
  /**
   * 適格請求書の発行者でない相手からの仕入の上限を数える課税期間。`prior_inclusive_minor` は、
   * この課税期間に同じ相手から既に仕入れた額（税込）の合計。数えるのは呼び出し側で、基盤は受け取って当てる。
   */
  period: Readonly<{ starts_on: string; prior_inclusive_minor: number }> | null
}>

/** 控除できる割合を求める一つの仕入。 */
export class TaxPurchaseValue {
  private static readonly FULL = new TaxRatioValue({ numerator: 1, denominator: 1 })
  private static readonly NONE = new TaxRatioValue({ numerator: 0, denominator: 1 })

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")
  private static readonly money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)

  private static readonly schema = z
    .strictObject({
      category: z.enum([
        "standard",
        "reduced_food",
        "reduced_newspaper",
        "exempt",
        "out_of_scope",
        "zero_rated",
      ]),
      taxed_on: TaxPurchaseValue.date,
      inclusive_minor: TaxPurchaseValue.money,
      supplier: z.enum(["registered", "unregistered"]),
      records_kept: z.boolean(),
      period: z
        .strictObject({
          starts_on: TaxPurchaseValue.date,
          prior_inclusive_minor: TaxPurchaseValue.money,
        })
        .nullable(),
    })
    .refine(
      (value) => TaxPurchaseValue.isComplete(value),
      "period required for unregistered suppliers and must start on or before the transaction",
    )

  readonly category
  readonly taxed_on
  readonly inclusive_minor
  readonly supplier
  readonly records_kept
  readonly period

  constructor(props: Props) {
    const fields = TaxPurchaseValue.schema.parse(props)

    this.category = fields.category
    this.taxed_on = fields.taxed_on
    this.inclusive_minor = fields.inclusive_minor
    this.supplier = fields.supplier
    this.records_kept = fields.records_kept
    this.period = fields.period
    Object.freeze(this)
  }

  /** ほかの業務から受けた入力を確かめて組み立てる。形が違えば計算しない。 */
  static from(input: unknown) {
    const parsed = TaxPurchaseValue.schema.safeParse(input)

    return parsed.success
      ? new TaxPurchaseValue(parsed.data)
      : new UnprocessableError("tax_input_invalid")
  }

  /** 登録の無い相手は上限を数えるため課税期間が要り、課税期間は取引の日付より後に始まらない。 */
  static isComplete(input: Pick<Props, "taxed_on" | "supplier" | "period">) {
    if (input.period === null) {
      return input.supplier === "registered"
    }

    return input.period.starts_on <= input.taxed_on
  }

  /**
   * 控除できる割合を、取引の日付の版で示す。登録のある相手は全額、登録の無い相手は経過措置の割合を
   * 課税期間の上限の中だけに当て、上限を超えた部分と、帳簿と請求書等を保存しない仕入は控除しない。
   * どの特例を使うか、税額をどう積み上げるかは導入先が決める。
   */
  deduct() {
    const version = TaxDeductionVersionValue.on(this.taxed_on)

    if (!version) {
      return new UnprocessableError("tax_rule_unavailable")
    }

    if (this.reason !== "unregistered") {
      const ratio = this.reason === "registered" ? TaxPurchaseValue.FULL : TaxPurchaseValue.NONE

      return {
        rule_version: version.id,
        cap_version: null,
        reason: this.reason,
        portions: [{ inclusive_minor: this.inclusive_minor, ratio }],
      }
    }

    const cap = this.period ? TaxUnregisteredCapValue.forPeriod(this.period.starts_on) : null

    return {
      rule_version: version.id,
      cap_version: cap?.id ?? null,
      reason: this.reason,
      portions: this.portionsOf(version.unregistered_ratio, cap),
    }
  }

  /** 割合を決める理由。課税でない仕入と記録の無い仕入は、相手の登録を見ずに控除しない。 */
  private get reason() {
    if (new TaxCategoryValue({ name: this.category }).taxable === null) {
      return "not_taxable"
    }

    return this.records_kept ? this.supplier : "records_missing"
  }

  /** 登録の無い相手からの仕入を、上限の中と外の割合に分ける。 */
  private portionsOf(ratio: TaxRatioValue, cap: TaxUnregisteredCapValue | null) {
    if (!cap || !this.period) {
      return [{ inclusive_minor: this.inclusive_minor, ratio }]
    }

    const source = cap.split(this.inclusive_minor, this.period.prior_inclusive_minor)

    const portions = [
      { inclusive_minor: source.within, ratio },
      { inclusive_minor: source.over, ratio: TaxPurchaseValue.NONE },
    ].filter((portion) => portion.inclusive_minor > 0)

    return portions.length ? portions : [{ inclusive_minor: 0, ratio }]
  }
}
