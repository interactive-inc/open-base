import { z } from "zod"
import { affiliationRules } from "@open-base/core/external/affiliation/lib/affiliation-rules"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 所属の一つの版。期間は開始日を含み終了日を含まず、終わり方は終了日と一緒に指定する。 */
export const affiliationInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    person_id: id,
    organization_id: id,
    department_id: id.nullable(),
    title: z.string().trim().min(1).max(200).nullable(),
    starts_on: date,
    ends_on: date.nullable(),
    ending: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("left") }),
        z.strictObject({ type: z.literal("transferred"), next_id: id }),
        z.strictObject({ type: z.literal("unknown") }),
      ])
      .nullable(),
    status: z.enum(["active", "voided"]),
    reason,
  })
  .refine(affiliationRules.isWellFormedAffiliation, "invalid affiliation period")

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

/** 所属へのメモの一つの版。 */
export const affiliationNoteInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  affiliation_id: id,
  body: z.string().trim().min(1).max(10000),
  status: z.enum(["active", "retracted"]),
  reason,
})
