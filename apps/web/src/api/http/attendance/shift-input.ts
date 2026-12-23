import { z } from "zod"

/** 日時。会社の時間帯の日付にしても、年が4桁に収まる範囲に限る。 */
const instant = z.iso
  .datetime({ precision: 3 })
  .refine((value) => value >= "1900-01-01" && value < "9999-12-31", "date out of range")
const timelineSchema = z.strictObject({
  starts_at: instant,
  ends_at: instant,
  breaks: z.array(z.strictObject({ start: instant, end: instant })).max(64),
})
export const shiftInputSchema = z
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
