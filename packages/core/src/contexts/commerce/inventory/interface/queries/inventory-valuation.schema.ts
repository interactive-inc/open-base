import { z } from "zod"

export const inventoryValuationQuerySchema = z
  .strictObject({
    item_id: z.uuid().lowercase(),
    as_of: z.iso.date(),
    /** 総平均法の期の最初の日。移動平均法では null。 */
    period_starts_on: z.iso.date().nullable(),
    /** 総平均法の期首の在庫の金額。前の期の評価として呼び出し側が渡す。 */
    opening_amount_yen: z.number().int().min(0).nullable(),
  })
  .refine(
    (query) => query.period_starts_on === null || query.period_starts_on <= query.as_of,
    "the period starts on or before the date",
  )
