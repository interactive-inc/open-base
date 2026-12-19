import { z } from "zod"

export const orderCommandSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  quotation_id: z.uuid(),
  quotation_revision: z.number().int().min(2).max(2147483647),
  application_number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  confirmation_reference: z.string().trim().min(1).max(300),
  status: z.enum(["confirmed", "cancelled"]),
  reason: z.string().trim().min(1).max(1000),
})
export type OrderCommand = z.infer<typeof orderCommandSchema>
