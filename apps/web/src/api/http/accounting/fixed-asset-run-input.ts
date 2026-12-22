import { z } from "zod"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { fixedAssetMonthRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

export const fixedAssetRunInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.literal(0),
    fiscal_year: FixedAssetChangeValue.fiscalYearSchema,
    through_month: z.string().regex(fixedAssetMonthRules.FIXED_ASSET_MONTH_PATTERN),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((value) => {
    const range = fixedAssetMonthRules.fiscalYearRange(value.fiscal_year)
    return range !== null && range.first <= value.through_month && value.through_month <= range.last
  }, "month outside fiscal year")
