import { z } from "zod"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { fixedAssetMonthRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

type Props = Readonly<{
  id: string
  expected_revision: 0
  fiscal_year: { starts_on: string; ends_on: string }
  through_month: string
  reason: string
}>

export class FixedAssetRunChangeValue {
  readonly id
  readonly expected_revision
  readonly fiscal_year
  readonly through_month
  readonly reason

  constructor(props: Props) {
    const fields = FixedAssetRunChangeValue.schema.parse(props)

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.fiscal_year = fields.fiscal_year
    this.through_month = fields.through_month
    this.reason = fields.reason
    Object.freeze(this)
  }

  /** 一回の償却の記録に入れる資産の上限。残りは同じ月の次の記録で拾う。 */
  static readonly MAX_RUN_LINES = 200

  /**
   * 期間の償却の記録。事業年度と、償却を記録する最後の月を指定する。各資産は前に記録した月の次の月から
   * この月までを記録する。記録は一度だけの版で、訂正しない。
   */
  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.literal(0),
      fiscal_year: FixedAssetChangeValue.fiscalYearSchema,
      through_month: z.string().regex(fixedAssetMonthRules.FIXED_ASSET_MONTH_PATTERN),
      reason: z.string().trim().min(1).max(1000),
    })
    .refine((value) => {
      const range = fixedAssetMonthRules.fiscalYearRange(value.fiscal_year)
      return (
        range !== null && range.first <= value.through_month && value.through_month <= range.last
      )
    }, "month outside fiscal year")
}
