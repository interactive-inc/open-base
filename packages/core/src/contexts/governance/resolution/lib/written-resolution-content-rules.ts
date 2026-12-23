import type { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingContentRules } from "@open-base/core/governance/resolution/lib/meeting-content-rules"

type OfficerOrShareholder =
  | Readonly<{ kind: "director"; officer_id: string }>
  | Readonly<{ kind: "shareholder"; shareholder_id: string }>

/** 一つの版の中で成り立つ規則を確かめるときに見る、提案の内容。 */
type WrittenResolutionContent = Readonly<{
  body: string
  proposer: Readonly<{ kind: string }>
  targets: ReadonlyArray<Readonly<{ id: string }> & OfficerOrShareholder>
  auditors: ReadonlyArray<Readonly<{ id: string; officer_id: string }>>
}>

/** 固定した版の中で、提案した人を指す識別子。対象者と監査役には使わせない。 */
const PROPOSER_REFERENCE_ID = "00000000-0000-4000-8000-000000000000"

/** 提案の一つの版の中で成り立つ規則。版をまたぐ規則は `WrittenResolutionEntity` が持つ。 */
function check(value: WrittenResolutionContent, context: z.RefinementCtx) {
  const issue = (message: string) => context.addIssue({ code: "custom", message })
  const ids = [...value.targets.map((target) => target.id), ...value.auditors.map((a) => a.id)]

  if (!resolutionFieldsRules.unique(ids, (item) => item)) {
    issue("duplicate target")
  }

  if (ids.includes(PROPOSER_REFERENCE_ID)) {
    issue("reserved target id")
  }

  const references = [
    ...value.targets.map((target) =>
      target.kind === "director"
        ? `officer:${target.officer_id}`
        : `shareholder:${target.shareholder_id}`,
    ),
    ...value.auditors.map((auditor) => `officer:${auditor.officer_id}`),
  ]

  if (!resolutionFieldsRules.unique(references, (item) => item)) {
    issue("duplicate target reference")
  }

  if (value.body === "board") {
    if (value.targets.some((target) => target.kind !== "director")) {
      issue("a board proposal asks directors")
    }

    if (value.proposer.kind !== "director") {
      issue("a director proposes to the board")
    }

    if (value.targets.length + value.auditors.length > meetingContentRules.MAX_MEETING_OFFICERS) {
      issue("too many officers")
    }
  } else {
    if (value.targets.some((target) => target.kind !== "shareholder")) {
      issue("a shareholders proposal asks shareholders")
    }

    if (value.auditors.length > 0) {
      issue("auditors object only to a board proposal")
    }
  }
}
export const writtenResolutionContentRules = Object.freeze({ PROPOSER_REFERENCE_ID, check })
