import { z } from "zod"

const instant = z.iso
  .datetime({ precision: 3 })
  .refine((value) => new Date(value).toISOString() === value)
export const leaveCommandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    reason: z.string().trim().min(1).max(500),
    action: z.enum(["notify", "reschedule", "take", "cancel", "correct"]),
    starts_at: instant,
    ends_at: instant,
    category: z.enum(["annual", "special", "other"]),
    reference: z.string().trim().min(1).max(200).optional(),
  })
  .refine(
    (c) => c.ends_at > c.starts_at && (!["take", "correct"].includes(c.action) || !!c.reference),
  )
export type LeaveCommand = z.infer<typeof leaveCommandSchema>
