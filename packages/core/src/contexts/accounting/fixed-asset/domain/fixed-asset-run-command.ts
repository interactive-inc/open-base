import { z } from "zod"
import { fixedAssetFiscalYearSchema } from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-command"
import {
  FIXED_ASSET_MONTH_PATTERN,
  fiscalYearRange,
} from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"

/** 一回の償却の記録に入れる資産の上限。残りは同じ月の次の記録で拾う。 */
export const MAX_RUN_LINES = 200

/**
 * 期間の償却の記録。事業年度と、償却を記録する最後の月を指定する。各資産は前に記録した月の次の月から
 * この月までを記録する。記録は一度だけの版で、訂正しない。
 */
export const fixedAssetRunCommandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.literal(0),
    fiscal_year: fixedAssetFiscalYearSchema,
    through_month: z.string().regex(FIXED_ASSET_MONTH_PATTERN),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((value) => {
    const range = fiscalYearRange(value.fiscal_year)
    return range !== null && range.first <= value.through_month && value.through_month <= range.last
  }, "month outside fiscal year")
export type FixedAssetRunCommand = z.infer<typeof fixedAssetRunCommandSchema>
