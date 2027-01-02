import { z } from "zod"

const id = z.uuid().lowercase()
const number = z.string().trim().min(1).max(100)

export const inventoryDispatchInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(3),
    status: z.enum(["reserved", "instructed", "shipped", "released"]),
    stock: z.strictObject({
      item_id: id,
      order_line: z.number().int().positive().optional(),
      location_id: id,
      quantity: z.number().int().positive().max(1_000_000_000_000),
      unit: z.string().regex(/^[a-z][a-z0-9_]{0,29}$/u),
      lot_number: number.optional(),
      serial_number: number.optional(),
      expires_on: z.iso.date().optional(),
    }),
    order_id: id.nullable(),
    movement_id: id.nullable(),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(
    (command) => !!command.order_id || command.stock.order_line === undefined,
    "order_line requires order_id",
  )
  .refine(
    (command) => (command.status === "shipped") === (command.movement_id !== null),
    "Only shipment requires a new issue ID",
  )
