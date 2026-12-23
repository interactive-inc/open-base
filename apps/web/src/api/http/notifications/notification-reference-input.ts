import { z } from "zod"

/** 通知の発生元、開く先、見える範囲を指す参照。種類は業務の名前空間を頭に付ける。 */
export const notificationReferenceInputSchema = z.strictObject({
  type: z
    .string()
    .min(3)
    .max(100)
    .regex(/^[a-z][a-z0-9_-]{0,62}:[a-z][a-z0-9_-]*(?:[.:][a-z][a-z0-9_-]*)*$/u),
  id: z.string().min(1).max(512),
})
