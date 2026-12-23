import { z } from "zod"

/** ある日の終わりの在庫の数の問い合わせ。 */
export const inventoryOnHandQuerySchema = z.strictObject({
  as_of: z.iso.date(),
  item_id: z.uuid().lowercase().optional(),
  location_id: z.uuid().lowercase().optional(),
})
