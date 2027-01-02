import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const reason = z.string().trim().min(1).max(3000)

/** カスタマーハラスメントの事案の一つの版。引き上げた版だけが引き上げ先のロールを持つ。 */
export const inquiryHarassmentInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    inquiry_id: id,
    raised_on: date,
    raised_by_employee_id: z.string().regex(/^\S{1,128}$/),
    action: z.enum(["flagged", "escalated"]),
    escalated_to: z.string().min(3).max(100).nullable(),
    reason,
  })
  .refine(
    (value) => (value.action === "escalated") === (value.escalated_to !== null),
    "an escalation names the role and a flag does not",
  )
