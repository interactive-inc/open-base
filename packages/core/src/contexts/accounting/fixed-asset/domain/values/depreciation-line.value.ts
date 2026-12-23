import { z } from "zod"
import { FixedAssetMonthValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"

type Props = Readonly<{
  from_month: string
  to_month: string
  fiscal_year: Readonly<{ starts_on: string; ends_on: string }>
  amount_yen: number
  accumulated_yen: number
  /** この事業年度の期首までの償却累計額。 */
  fy_accumulated_before_yen: number
  /** 200%定率法で改定償却率に切り替えた改定取得価額。 */
  revised_base_yen: number | null
  /** 一括償却資産が供用した事業年度の初めから数えた月の数。 */
  elapsed_months: number | null
  book_after_yen: number
  cost_yen: number
}>

/** 一つの資産の一回の償却。`from_month` から `to_month` までの月の償却額と、記録した後の状態。 */
export class DepreciationLineValue {
  private static readonly yen = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
  private static readonly month = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

  private static readonly schema = z.strictObject({
    from_month: DepreciationLineValue.month,
    to_month: DepreciationLineValue.month,
    fiscal_year: z
      .strictObject({ starts_on: z.iso.date(), ends_on: z.iso.date() })
      .refine((year) => FixedAssetYearValue.isFiscalYear(year), "invalid fiscal year"),
    amount_yen: DepreciationLineValue.yen,
    accumulated_yen: DepreciationLineValue.yen,
    fy_accumulated_before_yen: DepreciationLineValue.yen,
    revised_base_yen: DepreciationLineValue.yen.nullable(),
    elapsed_months: z.number().int().nonnegative().nullable(),
    book_after_yen: DepreciationLineValue.yen,
    cost_yen: DepreciationLineValue.yen,
  })

  readonly from_month
  readonly to_month
  readonly fiscal_year
  readonly amount_yen
  readonly accumulated_yen
  readonly fy_accumulated_before_yen
  readonly revised_base_yen
  readonly elapsed_months
  readonly book_after_yen
  readonly cost_yen

  constructor(props: Props) {
    const fields = DepreciationLineValue.schema.parse(props)

    this.from_month = fields.from_month
    this.to_month = fields.to_month
    this.fiscal_year = new FixedAssetYearValue(fields.fiscal_year)
    this.amount_yen = fields.amount_yen
    this.accumulated_yen = fields.accumulated_yen
    this.fy_accumulated_before_yen = fields.fy_accumulated_before_yen
    this.revised_base_yen = fields.revised_base_yen
    this.elapsed_months = fields.elapsed_months
    this.book_after_yen = fields.book_after_yen
    this.cost_yen = fields.cost_yen
    Object.freeze(this)
  }

  /** この事業年度に記録した償却額。 */
  get yearAmount() {
    return this.accumulated_yen - this.fy_accumulated_before_yen
  }

  /** 次に記録する月。 */
  get nextMonth() {
    return new FixedAssetMonthValue({ value: this.to_month }).plus(1)
  }

  /** 事業年度の最後の月まで記録したか。 */
  get closesYear() {
    return this.to_month === this.fiscal_year.last.value
  }
}
