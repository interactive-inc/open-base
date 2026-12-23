import { z } from "zod"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"

export const fixedAssetRunInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.literal(0),
    fiscal_year: z
      .strictObject({ starts_on: z.iso.date(), ends_on: z.iso.date() })
      .refine(FixedAssetYearValue.isFiscalYear, "invalid fiscal year"),
    through_month: z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(
    (value) => FixedAssetYearValue.includesMonth(value.fiscal_year, value.through_month),
    "month outside fiscal year",
  )
