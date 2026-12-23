import { z } from "zod"

/** ある日の終わりの在庫の数の問い合わせ。 */
export const inventoryOnHandQuerySchema = z.strictObject({
  as_of: z.iso.date(),
  item_id: z.uuid().lowercase().optional(),
  location_id: z.uuid().lowercase().optional(),
})

/** 品目の評価の問い合わせ。期の最初の日と期首の金額は総平均法だけが使う。 */
export const inventoryValuationQuerySchema = z
  .strictObject({
    item_id: z.uuid().lowercase(),
    as_of: z.iso.date(),
    period_starts_on: z.iso.date().optional(),
    opening_amount_yen: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  })
  .refine(
    (query) => query.period_starts_on === undefined || query.period_starts_on <= query.as_of,
    "the period starts on or before the date",
  )
