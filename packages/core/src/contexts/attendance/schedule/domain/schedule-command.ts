import { z } from "zod"

const instant = z.iso
  .datetime({ precision: 3 })
  .refine((value) => new Date(value).toISOString() === value)
export const scheduleCommandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    reason: z.string().trim().min(1).max(500),
    application_number: z.number().int().positive().optional(),
    action: z.enum(["plan", "overtime", "cancel", "apply"]),
    starts_at: instant,
    ends_at: instant,
  })
  .refine(
    (c) =>
      c.ends_at > c.starts_at && (c.action === "apply") === (c.application_number !== undefined),
  )
export type ScheduleCommand = z.infer<typeof scheduleCommandSchema>
