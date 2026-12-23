import { z } from "zod"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"

type Props = Readonly<{
  id: string
  expected_revision: 0
  fiscal_year: { starts_on: string; ends_on: string }
  through_month: string
  reason: string
}>

/**
 * 期間の償却の記録。事業年度と、償却を記録する最後の月を指定する。各資産は前に記録した月の次の月から
 * この月までを記録する。記録は一度だけの版で、訂正しない。
 */
export class FixedAssetRunChangeValue {
  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.literal(0),
      fiscal_year: z
        .strictObject({ starts_on: z.iso.date(), ends_on: z.iso.date() })
        .refine((year) => FixedAssetYearValue.isFiscalYear(year), "invalid fiscal year"),
      through_month: z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/),
      reason: z.string().trim().min(1).max(1000),
    })
    .refine(
      (value) => FixedAssetYearValue.includesMonth(value.fiscal_year, value.through_month),
      "month outside fiscal year",
    )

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
}
