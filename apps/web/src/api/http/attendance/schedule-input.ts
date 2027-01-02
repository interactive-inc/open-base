import { z } from "zod"

/** 日時。会社の時間帯の日付にしても、年が4桁に収まる範囲に限る。 */
const instant = z.iso
  .datetime({ precision: 3 })
  .refine((value) => value >= "1900-01-01" && value < "9999-12-31", "date out of range")
export const scheduleInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    reason: z.string().trim().min(1).max(500),
    application_number: z.number().int().positive().optional(),
    preview_correction: z.boolean().optional(),
    action: z.enum(["plan", "overtime", "cancel", "apply"]),
    starts_at: instant,
    ends_at: instant,
  })
  .refine(
    (c) =>
      c.ends_at > c.starts_at &&
      (c.action === "apply"
        ? c.application_number !== undefined
        : c.application_number === undefined ||
          (c.expected_revision > 0 && (c.action === "plan" || c.action === "cancel"))),
  )
  .refine(
    (c) =>
      !c.preview_correction ||
      (c.expected_revision > 0 &&
        c.application_number === undefined &&
        (c.action === "plan" || c.action === "cancel")),
  )
