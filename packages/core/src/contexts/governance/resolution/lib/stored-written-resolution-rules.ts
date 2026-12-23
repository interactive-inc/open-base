import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingContentRules } from "@open-base/core/governance/resolution/lib/meeting-content-rules"
import { writtenResolutionContentRules } from "@open-base/core/governance/resolution/lib/written-resolution-content-rules"
import { frozenReferencesRules } from "@open-base/core/governance/resolution/lib/frozen-references-rules"

export type StoredWrittenResolutionCommand = z.infer<typeof schema>

const targetSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    id: resolutionFieldsRules.id,
    kind: z.literal("director"),
    officer_id: resolutionFieldsRules.companyId,
  }),
  z.strictObject({
    id: resolutionFieldsRules.id,
    kind: z.literal("shareholder"),
    shareholder_id: resolutionFieldsRules.id,
  }),
])

/**
 * 保存した提案の版。対象者、監査役、提案した人の版と、取締役会では定款の定めの版を固定する。保存済みの行を読むための約束。
 */
const schema = z
  .strictObject({
    id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    body: z.enum(["shareholders", "board"]),
    proposed_on: resolutionFieldsRules.date,
    proposer: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("director"), officer_id: resolutionFieldsRules.companyId }),
      z.strictObject({ kind: z.literal("shareholder"), shareholder_id: resolutionFieldsRules.id }),
    ]),
    subject: resolutionFieldsRules.text(300),
    content: resolutionFieldsRules.text(20000),
    targets: z.array(targetSchema).min(1).max(1000),
    auditors: z
      .array(
        z.strictObject({
          id: resolutionFieldsRules.id,
          officer_id: resolutionFieldsRules.companyId,
        }),
      )
      .max(meetingContentRules.MAX_MEETING_OFFICERS),
    status: z.enum(["proposed", "withdrawn"]),
    reason: resolutionFieldsRules.text(1000),
    frozen: frozenReferencesRules.schema,
    articles_revision: z.number().int().min(1).nullable(),
  })
  .superRefine(writtenResolutionContentRules.check)
export const storedWrittenResolutionRules = Object.freeze({ schema })
