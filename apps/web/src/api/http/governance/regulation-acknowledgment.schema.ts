import { z } from "zod"

/** 従業員が確定の版を確認したことの記録。確認する版を指定する。 */
export const regulationAcknowledgmentCommandSchema = z.strictObject({
  revision: z.number().int().min(1).max(2147483647),
})
