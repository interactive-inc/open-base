import { z } from "zod"

/** 成果の承認か差し戻し。読んだ成果を番号とハッシュで指す。 */
export const taskReviewInputSchema = z.strictObject({
  commandId: z.uuid().lowercase(),
  expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(1).max(1000),
  resultId: z.uuid().lowercase(),
  resultDigest: z.string().regex(/^[0-9a-f]{64}$/),
})
