import { z } from "zod"

export const recognitionCommandSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  recipient_id: z.uuid().lowercase(),
  points: z.number().int().min(1).max(100),
  message: z.string().trim().min(1).max(1000),
  status: z.enum(["given", "cancelled"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(500).optional(),
})
export type RecognitionCommand = z.infer<typeof recognitionCommandSchema>
