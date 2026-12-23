import type { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingBodyRules } from "@open-base/core/governance/resolution/lib/meeting-body-rules"

/** 一つの版の中で成り立つ規則を確かめるときに見る、会議の内容。 */
type MeetingContent = Readonly<{
  body: string
  place: string | null
  online_method: string | null
  closed_at: string | null
  chair_attendee_id: string | null
  attendees: ReadonlyArray<
    | Readonly<{
        id: string
        kind: "director" | "auditor" | "accounting_advisor"
        officer_id: string
      }>
    | Readonly<{ id: string; kind: "shareholder"; shareholder_id: string }>
    | Readonly<{ id: string; kind: "other" }>
  >
  agenda: ReadonlyArray<Readonly<{ id: string; number: number }>>
  status: string
}>

/** 一つの会議か提案で任期を指せる役員等の上限。Companyの役員等の任期は一度に100件まで読む。 */
const MAX_MEETING_OFFICERS = 100

/** 会議の一つの版の中で成り立つ規則。版をまたぐ規則は `MeetingEntity` が持つ。 */
function check(value: MeetingContent, context: z.RefinementCtx) {
  const issue = (message: string) => context.addIssue({ code: "custom", message })

  if (value.place === null && value.online_method === null) {
    issue("a meeting has a place or an online method")
  }

  if (!resolutionFieldsRules.unique(value.attendees, (attendee) => attendee.id)) {
    issue("duplicate attendee")
  }

  const references = value.attendees.flatMap((attendee) =>
    "officer_id" in attendee
      ? [`officer:${attendee.officer_id}`]
      : attendee.kind === "shareholder"
        ? [`shareholder:${attendee.shareholder_id}`]
        : [],
  )

  if (!resolutionFieldsRules.unique(references, (reference) => reference)) {
    issue("duplicate attendee reference")
  }

  if (
    value.attendees.filter((attendee) => meetingBodyRules.isOfficerKind(attendee.kind)).length >
    MAX_MEETING_OFFICERS
  ) {
    issue("too many officers")
  }

  if (!resolutionFieldsRules.unique(value.agenda, (item) => item.id)) {
    issue("duplicate agenda item")
  }

  if (!resolutionFieldsRules.unique(value.agenda, (item) => String(item.number))) {
    issue("duplicate agenda number")
  }

  if (
    value.chair_attendee_id !== null &&
    !value.attendees.some((attendee) => attendee.id === value.chair_attendee_id)
  ) {
    issue("the chair is an attendee")
  }

  if (value.status === "held" && value.closed_at === null) {
    issue("a held meeting has a closing time")
  }

  if (
    value.body === "audit_board" &&
    value.attendees.some(
      (attendee) =>
        !(meetingBodyRules.AUDIT_BOARD_ATTENDEE_KINDS as readonly string[]).includes(attendee.kind),
    )
  ) {
    issue("an audit board takes auditors and attendees outside the registry")
  }
}
export const meetingContentRules = Object.freeze({ MAX_MEETING_OFFICERS, check })
