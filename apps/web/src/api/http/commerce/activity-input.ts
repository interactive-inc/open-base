import { z } from "zod"

export const activityInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  opportunity_id: z.uuid().lowercase(),
  name: z.string().trim().min(1).max(200),
  channel: z.enum(["call", "meeting", "visit", "email", "other"]),
  occurred_at: z.iso.datetime({ offset: true }),
  notes: z.string().trim().min(1).max(3000),
  status: z.enum(["recorded", "void"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
})
