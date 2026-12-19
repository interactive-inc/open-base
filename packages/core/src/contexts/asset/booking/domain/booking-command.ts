import { z } from "zod"

const instant = z.iso
  .datetime({ precision: 3 })
  .refine((value) => new Date(value).toISOString() === value)
export const bookingCommandSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  facility_id: z.uuid().lowercase(),
  starts_at: instant,
  ends_at: instant,
  status: z.enum(["reserved", "cancelled"]),
  reason: z.string().trim().min(1).max(300),
})
export type BookingCommand = z.infer<typeof bookingCommandSchema>
