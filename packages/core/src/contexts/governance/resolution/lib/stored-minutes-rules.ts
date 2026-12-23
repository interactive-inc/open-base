import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"

export type StoredMinutesCommand = z.infer<typeof schema>

/** 保存した議事録の版。会議の版、議題ごとの決議の版、訂正する確定の版を固定する。保存済みの行を読むための約束。 */
const schema = z.strictObject({
  meeting_id: resolutionFieldsRules.id,
  expected_revision: resolutionFieldsRules.revision,
  status: z.enum(["draft", "confirmed"]),
  form: z.enum(["paper", "electronic"]),
  proceedings: resolutionFieldsRules.text(20000),
  statements: resolutionFieldsRules.text(20000).nullable(),
  author_attendee_id: resolutionFieldsRules.id.nullable(),
  notes: resolutionFieldsRules.text(5000).nullable(),
  original: resolutionFieldsRules.resolutionAttachmentSchema.nullable(),
  correction_reason: resolutionFieldsRules.text(1000).nullable(),
  meeting_revision: z.number().int().min(1),
  resolution_revisions: z.array(
    z.strictObject({
      agenda_item_id: resolutionFieldsRules.id,
      revision: z.number().int().min(1),
    }),
  ),
  corrects_revision: z.number().int().min(1).nullable(),
})
export const storedMinutesRules = Object.freeze({ schema })
