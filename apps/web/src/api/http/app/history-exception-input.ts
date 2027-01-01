import { appKeySchema } from "@/api/http/app/app-key.schema"
import { recordIdSchema } from "@/api/http/app/record-id.schema"
import { z } from "zod"

const common = {
  appId: appKeySchema,
  exceptionId: z.uuid().lowercase(),
  reason: z.string().trim().min(1).max(500),
}

/** 履歴の例外の発行、一度限りの閲覧、取消、未確認の照会、確認の依頼。 */
export const historyExceptionInputSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("pending"),
    appId: common.appId,
    reason: common.reason,
    collectionId: appKeySchema.optional(),
    status: z.enum(["used", "revoked", "expired"]).optional(),
    after: z
      .strictObject({ expiresAt: z.int().positive(), exceptionId: common.exceptionId })
      .optional(),
    limit: z.int().min(1).max(100).default(25),
  }),
  z.strictObject({
    ...common,
    action: z.literal("issue"),
    recipient: z.uuid().lowercase(),
    incident: recordIdSchema,
    collectionId: appKeySchema,
    recordId: recordIdSchema,
    recordSequence: z.int().positive(),
    expiresAt: z.int().positive(),
  }),
  z.strictObject({
    ...common,
    action: z.enum(["read", "revoke", "review"]),
  }),
])
