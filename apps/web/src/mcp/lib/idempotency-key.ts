import { z } from "zod"

/** 同じ依頼の再送に使う鍵。 */
export const idempotencyKey = z
  .string()
  .regex(/^\S{1,255}$/)
  .describe("Reuse the same key when retrying the same request")
