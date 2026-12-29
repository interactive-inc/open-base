import { z } from "zod"

const body = z.string().trim().min(1).max(10000)

export const directMessageInput = z.union([
  z.strictObject({
    recipient_account_id: z.uuid().lowercase(),
    title: z.string().trim().min(1).max(200),
    body,
  }),
  z.strictObject({ thread_id: z.uuid().lowercase(), body }),
])
