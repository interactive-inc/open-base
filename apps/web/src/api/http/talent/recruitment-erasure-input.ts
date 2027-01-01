import { z } from "zod"

/** 候補者の情報を消す依頼。 */
export const recruitmentErasureInputSchema = z
  .strictObject({
    candidate_id: z.uuid().lowercase(),
    basis: z.enum(["retention_expired", "candidate_request"]),
    prepare_approval: z.literal(true).optional(),
    application_number: z.number().int().positive().optional(),
  })
  .refine(
    (record) => !record.prepare_approval || record.application_number === undefined,
    "choose approval preview or execution",
  )
