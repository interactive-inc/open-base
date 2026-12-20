import { z } from "zod"

export const activityCommandSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().min(0).max(2147483646),
  opportunity_id: z.uuid(),
  name: z.string().trim().min(1).max(200),
  channel: z.enum(["call", "meeting", "visit", "email", "other"]),
  occurred_at: z.iso.datetime({ offset: true }),
  notes: z.string().trim().min(1).max(3000),
  status: z.enum(["recorded", "void"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
})
export type ActivityCommand = z.infer<typeof activityCommandSchema>
