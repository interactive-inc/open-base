import { z } from "zod"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"

const id = z.uuid().lowercase()

const text = (max: number) => z.string().trim().min(1).max(max)

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({
    type: z.literal("registered"),
    application_number: FixedAssetChangeValue.applicationNumberSchema.nullable(),
  }),
  z.strictObject({ type: z.literal("correction_requested") }),
  z.strictObject({
    type: z.literal("corrected"),
    application_number: FixedAssetChangeValue.applicationNumberSchema.nullable(),
  }),
  z.strictObject({ type: z.literal("disposal_requested") }),
  z.strictObject({
    type: z.literal("disposed"),
    application_number: FixedAssetChangeValue.applicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("withdrawn") }),
])

export const fixedAssetInputSchema = FixedAssetChangeValue.contentSchema
  .extend({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 承認を待つ訂正の内容。訂正の申請の版だけが持つ。 */
    correction: FixedAssetChangeValue.contentSchema.nullable(),
    /** 除却と売却の内容。申請の版と記録の版が持つ。 */
    disposal: FixedAssetChangeValue.disposalSchema.nullable(),
    change,
    reason: text(1000),
  })
  .refine(FixedAssetChangeValue.isWellFormed, "invalid fixed asset")
