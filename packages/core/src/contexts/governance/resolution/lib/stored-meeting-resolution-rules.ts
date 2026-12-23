import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"

export type StoredMeetingResolutionCommand = z.infer<typeof schema>

/** 保存した決議の版。決議を記録したときの会議の版を固定する。保存済みの行を読むための約束。 */
const schema = z.strictObject({
  agenda_item_id: resolutionFieldsRules.id,
  meeting_id: resolutionFieldsRules.id,
  expected_revision: resolutionFieldsRules.revision,
  result: z.enum(["adopted", "rejected", "withdrawn", "reported"]),
  votes: z
    .strictObject({
      for: z.number().int().min(0).max(1_000_000_000_000),
      against: z.number().int().min(0).max(1_000_000_000_000),
      abstained: z.number().int().min(0).max(1_000_000_000_000),
    })
    .nullable(),
  special_interest_attendee_ids: resolutionFieldsRules.distinct(resolutionFieldsRules.id, 0, 50),
  summary: resolutionFieldsRules.text(5000).nullable(),
  reason: resolutionFieldsRules.text(1000),
  meeting_revision: z.number().int().min(1),
})
export const storedMeetingResolutionRules = Object.freeze({ schema })
