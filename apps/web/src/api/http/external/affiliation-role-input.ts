import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 所属に付ける、相手側の決裁の流れでの役割の一つの版。 */
export const affiliationRoleInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  affiliation_id: id,
  role: z.enum(["drafter", "approver", "influencer", "user"]),
  evidence: z.enum(["business_card", "self_reported", "inferred", "meeting", "document", "other"]),
  checked_on: date,
  status: z.enum(["active", "retracted"]),
  reason,
})
