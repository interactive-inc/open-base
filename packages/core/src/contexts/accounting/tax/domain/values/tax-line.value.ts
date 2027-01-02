import { UnprocessableError } from "@open-base/core/lib/errors"
import { z } from "zod"
import { TaxCategoryValue } from "@open-base/core/accounting/tax/domain/values/tax-category.value"
import { TaxRateVersionValue } from "@open-base/core/accounting/tax/domain/values/tax-rate-version.value"

type Props = Readonly<{
  category: TaxCategoryValue["name"]
  amount_minor: number
  taxed_on: string
  date_basis: "delivery" | "service_completion" | "original_sale"
  transitional:
    | { type: "subscription"; concluded_on: string; received_on: string }
    | {
        type: "mail_order"
        prepared_on?: string
        preparation_evidence?: string
        presented_on: string
        presentation_evidence?: string
        applied_on: string
      }
    | null
}>

/** 請求書の一つの明細。金額は円の整数で、値引きは負の値で書ける。税率は取引の日付で選ぶ。 */
export class TaxLineValue {
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly schema = z.strictObject({
    category: z.enum([
      "standard",
      "reduced_food",
      "reduced_newspaper",
      "exempt",
      "out_of_scope",
      "zero_rated",
    ]),
    amount_minor: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
    taxed_on: TaxLineValue.date,
    /**
     * 税率を選んだ日付の根拠。引渡し（出荷や検収など継続して使う計上の基準）、役務の提供の完了、
     * 返品・値引き・貸倒れのもとになった販売の日。
     */
    date_basis: z.enum(["delivery", "service_completion", "original_sale"]),
    /** 経過措置で8%のまま残す取引と、その判定に使った日付。 */
    transitional: z
      .discriminatedUnion("type", [
        z.strictObject({
          type: z.literal("subscription"),
          concluded_on: TaxLineValue.date,
          received_on: TaxLineValue.date,
        }),
        z.strictObject({
          type: z.literal("mail_order"),
          prepared_on: TaxLineValue.date.optional(),
          preparation_evidence: z.string().trim().min(1).max(40).optional(),
          presented_on: TaxLineValue.date,
          presentation_evidence: z.string().trim().min(1).max(40).optional(),
          applied_on: TaxLineValue.date,
        }),
      ])
      .nullable(),
  })

  readonly category
  readonly amount_minor
  readonly taxed_on
  readonly date_basis
  readonly transitional

  constructor(props: Props) {
    const fields = TaxLineValue.schema.parse(props)

    this.category = fields.category
    this.amount_minor = fields.amount_minor
    this.taxed_on = fields.taxed_on
    this.date_basis = fields.date_basis
    this.transitional = fields.transitional
    Object.freeze(this)
  }

  /** ほかの業務から受けた明細が、税額を計算できる形か。 */
  static isValid(this: void, input: unknown): input is Props {
    return TaxLineValue.schema.safeParse(input).success
  }

  /** 請求書で対価を合計する組の種類。 */
  get kind() {
    return new TaxCategoryValue({ name: this.category }).kind
  }

  /**
   * 取引の日付で選んだ規則の版と税率。経過措置を申告した明細は、その版に経過措置があり、区分と判定の日付が
   * 要件に合うときだけ経過措置の税率にする。合わなければ黙って通常の税率にせず拒否する。
   */
  resolveRate() {
    const version = TaxRateVersionValue.on(this.taxed_on)

    if (!version) {
      return new UnprocessableError("tax_rule_unavailable")
    }

    const category = new TaxCategoryValue({ name: this.category })

    if (!this.transitional) {
      return { version: version.id, rate: version.rateOf(category) }
    }

    const rate = version.transitionalRateOf(category, this.transitional)

    return rate
      ? { version: version.id, rate }
      : new UnprocessableError("tax_transitional_not_applicable")
  }
}
