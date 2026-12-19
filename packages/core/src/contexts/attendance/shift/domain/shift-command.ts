import { z } from "zod"

const instant = z.iso
  .datetime({ precision: 3 })
  .refine((value) => new Date(value).toISOString() === value)
export const timelineSchema = z.strictObject({
  starts_at: instant,
  ends_at: instant,
  breaks: z.array(z.strictObject({ start: instant, end: instant })).max(64),
})
export const shiftCommandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    reason: z.string().trim().min(1).max(500),
    application_number: z.number().int().positive().optional(),
    action: z.enum([
      "clock_in",
      "break_start",
      "break_end",
      "clock_out",
      "correct",
      "close",
      "void",
      "withdraw",
      "apply",
    ]),
    correction: timelineSchema.optional(),
  })
  .refine(
    (c) =>
      (c.action === "correct") === (c.correction !== undefined) &&
      (c.action === "apply") === (c.application_number !== undefined),
  )

export type ShiftCommand = z.infer<typeof shiftCommandSchema>
