import { z } from "zod"

/** 掲載中の告知を確認した記録。確認するのは本文の版（`content_revision`）。 */
export const acknowledgmentCommandSchema = z.strictObject({
  revision: z.number().int().min(1).max(2147483647),
})
