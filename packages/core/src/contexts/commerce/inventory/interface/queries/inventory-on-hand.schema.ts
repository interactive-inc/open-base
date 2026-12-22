import { z } from "zod"

export const inventoryOnHandQuerySchema = z.strictObject({
  as_of: z.iso.date(),
  item_id: z.uuid().lowercase().optional(),
  location_id: z.uuid().lowercase().optional(),
})
