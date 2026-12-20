import { z } from "zod"

const instant = z.iso
  .datetime({ precision: 3 })
  .refine((value) => new Date(value).toISOString() === value)
export const bookingCommandSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative().max(2147483646),
  facility_id: z.uuid().lowercase(),
  starts_at: instant,
  ends_at: instant,
  status: z.enum(["reserved", "cancelled"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(300).optional(),
})
export type BookingCommand = z.infer<typeof bookingCommandSchema>
