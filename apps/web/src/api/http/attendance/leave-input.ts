import { z } from "zod"

/** 日時。会社の時間帯の日付にしても、年が4桁に収まる範囲に限る。 */
const instant = z.iso
  .datetime({ precision: 3 })
  .refine((value) => value >= "1900-01-01" && value < "9999-12-31", "date out of range")
export const leaveInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    reason: z.string().trim().min(1).max(500),
    action: z.enum(["notify", "reschedule", "take", "cancel", "correct"]),
    starts_at: instant,
    ends_at: instant,
    category: z.enum(["annual", "special", "other"]),
    reference: z.string().trim().min(1).max(200).optional(),
    deduction: z
      .strictObject({
        grant_id: z.uuid().lowercase(),
        grant_revision: z.number().int().positive(),
        unit: z.enum(["day", "hour"]),
        amount: z.number().multipleOf(0.5).positive().max(100000),
      })
      .optional(),
  })
  .refine(
    (c) =>
      c.ends_at > c.starts_at &&
      (["take", "correct"].includes(c.action) ? !!c.reference : c.deduction === undefined),
  )
