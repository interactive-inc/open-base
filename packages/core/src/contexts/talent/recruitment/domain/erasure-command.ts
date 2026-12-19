import { z } from "zod"

/**
 * 候補者の消去の依頼。`retention_expired` は求人ごとに定めた期限を過ぎた候補者、
 * `candidate_request` は本人の求めで期限の前に消す候補者。理由は自由記述にせず、この区分で残す。
 */
export const erasureCommandSchema = z.strictObject({
  candidate_id: z.uuid().lowercase(),
  basis: z.enum(["retention_expired", "candidate_request"]),
})
export type ErasureCommand = z.infer<typeof erasureCommandSchema>
