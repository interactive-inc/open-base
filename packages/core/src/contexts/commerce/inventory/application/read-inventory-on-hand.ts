import { z } from "zod"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"

type Context = Readonly<{ entries: Pick<InventoryEntryAdapter, "readOnHand"> }>

export const inventoryOnHandQuerySchema = z.strictObject({
  as_of: z.iso.date(),
  item_id: z.uuid().lowercase().optional(),
  location_id: z.uuid().lowercase().optional(),
})

/**
 * ある日の終わりの、品目と置き場ごとの在庫の数を読む。0の組は返さない。過去の日付を指すと、その日までに有効日のある
 * 入出庫だけを数え、後から過去の日付で記録した入出庫も含む。返した品目の識別子と版を監査に残す。
 */
export async function readInventoryOnHand(
  c: Context,
  input: z.input<typeof inventoryOnHandQuerySchema>,
) {
  const query = inventoryOnHandQuerySchema.parse(input)
  return { as_of: query.as_of, balances: await c.entries.readOnHand(query) }
}
