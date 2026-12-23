import { z } from "zod"

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

/** 作業を別の人へ引き継ぐ依頼。 */
export const taskHandoverRequestInputSchema = z.strictObject({
  commandId: z.uuid().lowercase(),
  expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(1).max(1000),
  toAccountId: zAccountId,
})
