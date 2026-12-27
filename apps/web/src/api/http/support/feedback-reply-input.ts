import { z } from "zod"

/** 報告への返信。 */
export const feedbackReplyInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  body: z.string().trim().min(1).max(10000),
})
