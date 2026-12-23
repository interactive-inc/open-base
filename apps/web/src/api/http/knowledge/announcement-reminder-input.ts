import { z } from "zod"

/** 未確認の人への通知。本文の版（`content_revision`）を指定し、版が変わっていれば送らない。 */
export const reminderCommandSchema = z.strictObject({
  revision: z.number().int().min(1).max(2147483647),
  /** 知らせる理由。省ける。書いたときは通知の記録に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})
