import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 所属へのメモの一つの版。 */
export const affiliationNoteInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  affiliation_id: id,
  body: z.string().trim().min(1).max(10000),
  status: z.enum(["active", "retracted"]),
  reason,
})
