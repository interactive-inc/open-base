import { z } from "zod"

/** 称賛を送るか取り消す依頼。 */
export const recognitionInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  recipient_id: z.string().regex(/^\S{1,128}$/),
  points: z.number().int().min(1).max(100),
  message: z.string().trim().min(1).max(1000),
  status: z.enum(["given", "cancelled"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(500).optional(),
})
