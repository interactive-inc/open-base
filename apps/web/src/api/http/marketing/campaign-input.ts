import { z } from "zod"
import { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"

const id = z.uuid().lowercase()
const text = z.string().trim().min(1)

/** キャンペーンの一つの版。分からない項目は null で渡す。 */
export const campaignInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    channel: z.enum(["call", "email", "fax", "post", "event", "web", "other"]),
    status: z.enum(["planned", "active", "finished", "cancelled"]),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
    parent_id: id.nullable(),
    owner_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    note: text.nullable(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: text.optional(),
  })
  .refine(CampaignChangeValue.isConsistent, "inconsistent campaign")
  .refine(CampaignChangeValue.isReadableInList, "campaign too long")
