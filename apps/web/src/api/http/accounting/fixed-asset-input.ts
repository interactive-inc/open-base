import { z } from "zod"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"

const id = z.uuid().lowercase()

const text = (max: number) => z.string().trim().min(1).max(max)
const date = z.iso.date()
const yen = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const applicationNumber = z.number().int().positive().max(2147483647)

/** 資産の内容。訂正の申請は、直す前の内容と直した後の内容を同じ形で送る。 */
const content = z.strictObject({
  name: text(200),
  category: text(100),
  acquired_on: date,
  service_started_on: date,
  acquisition_cost_yen: yen.positive(),
  method: z.enum(["straight_line", "declining_balance", "lump_sum", "immediate", "immediate_sme"]),
  useful_life_years: z.number().int().min(2).max(100).nullable(),
  property_tax_class: z
    .enum(["structure", "machinery", "vessel", "aircraft", "vehicle", "tools_furniture"])
    .nullable(),
  organization_unit_id: id.nullable(),
  equipment: z
    .strictObject({ id, revision: z.number().int().positive().max(2147483647) })
    .optional(),
  location: z.strictObject({ municipality: text(100), detail: text(200).nullable() }),
  opening: z
    .strictObject({
      on: date,
      accumulated_yen: yen,
      revised_base_yen: yen.positive().nullable(),
    })
    .nullable(),
  acquisition_fiscal_year: z.strictObject({ starts_on: date, ends_on: date }).optional(),
  non_core_lending: z.literal(true).optional(),
})

const disposal = z.strictObject({
  kind: z.enum(["disposed", "sold"]),
  on: date,
  fiscal_year: z
    .strictObject({ starts_on: date, ends_on: date })
    .refine(FixedAssetYearValue.isFiscalYear, "invalid fiscal year"),
  proceeds_yen: yen,
  reason: text(1000),
})

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({
    type: z.literal("registered"),
    application_number: applicationNumber.nullable(),
  }),
  z.strictObject({ type: z.literal("correction_requested") }),
  z.strictObject({
    type: z.literal("corrected"),
    application_number: applicationNumber.nullable(),
  }),
  z.strictObject({ type: z.literal("disposal_requested") }),
  z.strictObject({
    type: z.literal("disposed"),
    application_number: applicationNumber,
  }),
  z.strictObject({ type: z.literal("withdrawn") }),
])

export const fixedAssetInputSchema = content
  .extend({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 承認を待つ訂正の内容。訂正の申請の版だけが持つ。 */
    correction: content.nullable(),
    /** 除却と売却の内容。申請の版と記録の版が持つ。 */
    disposal: disposal.nullable(),
    change,
    reason: text(1000),
  })
  .refine(FixedAssetChangeValue.isWellFormed, "invalid fixed asset")
