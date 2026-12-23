import { z } from "zod"

/** 引き継ぎの受諾か辞退。 */
export const taskHandoverAnswerInputSchema = z.strictObject({
  commandId: z.uuid().lowercase(),
  expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(1).max(1000),
  handoverId: z.uuid().lowercase(),
})
