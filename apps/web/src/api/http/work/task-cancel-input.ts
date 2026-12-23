import { z } from "zod"

/** 作業を取り消す依頼。作業の番号は経路で決まる。 */
export const taskCancelInputSchema = z.strictObject({
  commandId: z.uuid().lowercase(),
  expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(1).max(1000),
})
