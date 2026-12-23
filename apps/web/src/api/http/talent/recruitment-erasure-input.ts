import { z } from "zod"

/** 候補者の情報を消す依頼。 */
export const recruitmentErasureInputSchema = z.strictObject({
  candidate_id: z.uuid().lowercase(),
  basis: z.enum(["retention_expired", "candidate_request"]),
})
