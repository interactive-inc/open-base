import {
  PROPOSER_REFERENCE_ID,
  type FrozenOfficer,
  type FrozenReferences,
  type MeetingCommand,
  type MeetingResolutionCommand,
  type MinutesCommand,
  type MinutesSignatureCommand,
  type ResolutionInspectionCommand,
  type StoredMeetingCommand,
  type WrittenConsentCommand,
  type WrittenResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type { MeetingVersion } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"

export const today = "2027-06-30"
export const now = new Date("2027-06-30T12:00:00+09:00")

/** 会社の時刻の地域を日本として、日時を暦日に直す。 */
export const dateOf = (instant: string) =>
  new Date(Date.parse(instant) + 9 * 3_600_000).toISOString().slice(0, 10)

let sequence = 0

/** 試験ごとに別の識別子を返す。 */
export function nextId() {
  sequence += 1
  return `eeeeeeee-eeee-4eee-8eee-${sequence.toString(16).padStart(12, "0")}`
}

export const sha = "a".repeat(64)

/** 取締役会の出席者。取締役二人と監査役一人。 */
export function boardAttendees() {
  return [
    { id: nextId(), kind: "director", office_assignment_id: "appointment-1", method: "in_person" },
    { id: nextId(), kind: "director", office_assignment_id: "appointment-2", method: "online" },
    { id: nextId(), kind: "auditor", office_assignment_id: "appointment-3", method: "in_person" },
  ] satisfies MeetingCommand["attendees"]
}

/** 開催した取締役会の最初の版。議題は決議を求める議案と報告の二つ。 */
export function meetingOf(extra: Partial<MeetingCommand> = {}): MeetingCommand {
  const attendees = extra.attendees ?? boardAttendees()
  return {
    id: nextId(),
    expected_revision: 0,
    body: "board",
    title: "Regular board meeting",
    held_on: "2027-06-25",
    opened_at: "10:00",
    closed_at: "11:00",
    place: "Head office meeting room",
    online_method: "Video conference",
    chair_attendee_id: attendees[0]?.id ?? null,
    attendees,
    agenda: [
      { id: nextId(), number: 1, title: "Approve the budget", kind: "resolution", proposer: null },
      { id: nextId(), number: 2, title: "Business report", kind: "report", proposer: null },
    ],
    status: "held",
    reason: "Held as scheduled",
    ...extra,
  }
}

/** 出席者に合わせて固定した版。 */
export function frozenOf(
  command: Pick<MeetingCommand, "attendees">,
  shareholderRevision = 1,
): FrozenReferences {
  return {
    officers: command.attendees.flatMap((attendee): FrozenOfficer[] =>
      attendee.kind === "director" || attendee.kind === "auditor"
        ? [
            {
              attendee_id: attendee.id,
              office_assignment_id: attendee.office_assignment_id,
              office_assignment_revision: 1,
              employee_id: `employee-${attendee.office_assignment_id}`,
              office_id: `office-${attendee.office_assignment_id}`,
              office_revision: 1,
              office_name: attendee.kind === "director" ? "Director" : "Auditor",
              position_id: `position-${attendee.kind}`,
              position_revision: 1,
              position_name: attendee.kind === "director" ? "Director" : "Auditor",
              organization_revision: 1,
            },
          ]
        : [],
    ),
    shareholders: command.attendees.flatMap((attendee) =>
      attendee.kind === "shareholder"
        ? [
            {
              attendee_id: attendee.id,
              shareholder_id: attendee.shareholder_id,
              shareholder_revision: shareholderRevision,
            },
          ]
        : [],
    ),
  }
}

/** 保存した会議の版。 */
export function meetingVersionOf(command: MeetingCommand, revision = 1): MeetingVersion {
  const snapshot: StoredMeetingCommand = {
    ...command,
    expected_revision: revision - 1,
    frozen: frozenOf(command),
  }
  return { revision, snapshot }
}

/** 議題の結果。決議を求める議案は可決、報告は報告。 */
export function resolutionOf(
  meeting: MeetingCommand,
  index: number,
  extra: Partial<MeetingResolutionCommand> = {},
): MeetingResolutionCommand {
  const item = meeting.agenda[index]!
  return {
    agenda_item_id: item.id,
    meeting_id: meeting.id,
    expected_revision: 0,
    result: item.kind === "report" ? "reported" : "adopted",
    votes: null,
    special_interest_attendee_ids: [],
    summary: null,
    reason: "Recorded after the meeting",
    ...extra,
  }
}

/** 議事録の下書きの最初の版。作成者は最初の取締役。 */
export function minutesOf(
  meeting: MeetingCommand,
  extra: Partial<MinutesCommand> = {},
): MinutesCommand {
  return {
    meeting_id: meeting.id,
    expected_revision: 0,
    status: "draft",
    form: "electronic",
    proceedings: "The chair opened the meeting and the budget was approved.",
    statements: null,
    author_attendee_id: meeting.attendees.find((attendee) => attendee.kind === "director")!.id,
    notes: null,
    original: { attachment_id: nextId(), sha256: sha },
    correction_reason: null,
    ...extra,
  }
}

/** 議事録の版への署名の記録。 */
export function signatureOf(
  meeting: MeetingCommand,
  attendeeId: string,
  minutesRevision: number,
  extra: Partial<MinutesSignatureCommand> = {},
): MinutesSignatureCommand {
  return {
    id: nextId(),
    expected_revision: 0,
    meeting_id: meeting.id,
    minutes_revision: minutesRevision,
    attendee_id: attendeeId,
    method: "electronic_signature",
    verification: {
      attachment_id: nextId(),
      sha256: sha,
      outcome: "verified",
      verifier: "Example signature service",
      verified_at: "2027-06-28T09:00:00+09:00",
    },
    note: null,
    ...extra,
  }
}

/** 取締役会の決議の省略の提案。対象者は取締役二人、監査役一人。 */
export function writtenOf(extra: Partial<WrittenResolutionCommand> = {}): WrittenResolutionCommand {
  return {
    id: nextId(),
    expected_revision: 0,
    body: "board",
    proposed_on: "2027-06-20",
    proposer: { kind: "director", office_assignment_id: "appointment-1" },
    subject: "Open a branch office",
    content: "Open a branch office in Example City.",
    targets: [
      { id: nextId(), kind: "director", office_assignment_id: "appointment-1" },
      { id: nextId(), kind: "director", office_assignment_id: "appointment-2" },
    ],
    auditors: [{ id: nextId(), office_assignment_id: "appointment-3" }],
    status: "proposed",
    reason: "Proposed by the representative director",
    ...extra,
  }
}

/** 提案に合わせて固定した版。 */
export function writtenFrozenOf(command: WrittenResolutionCommand): FrozenReferences {
  const officers = [
    ...command.targets.flatMap((target) =>
      target.kind === "director"
        ? [
            {
              id: target.id,
              kind: "director" as const,
              office_assignment_id: target.office_assignment_id,
            },
          ]
        : [],
    ),
    ...command.auditors.map((auditor) => ({
      id: auditor.id,
      kind: "auditor" as const,
      office_assignment_id: auditor.office_assignment_id,
    })),
    ...(command.proposer.kind === "director"
      ? [
          {
            id: PROPOSER_REFERENCE_ID,
            kind: "director" as const,
            office_assignment_id: command.proposer.office_assignment_id,
          },
        ]
      : []),
  ]
  const shareholders = [
    ...command.targets.flatMap((target) =>
      target.kind === "shareholder"
        ? [
            {
              attendee_id: target.id,
              shareholder_id: target.shareholder_id,
              shareholder_revision: 1,
            },
          ]
        : [],
    ),
    ...(command.proposer.kind === "shareholder"
      ? [
          {
            attendee_id: PROPOSER_REFERENCE_ID,
            shareholder_id: command.proposer.shareholder_id,
            shareholder_revision: 1,
          },
        ]
      : []),
  ]
  return {
    officers: frozenOf({
      attendees: officers.map((officer) => ({ ...officer, method: "other" as const })),
    }).officers,
    shareholders,
  }
}

/** 決議の省略への同意。 */
export function consentOf(
  proposalId: string,
  targetId: string,
  extra: Partial<WrittenConsentCommand> = {},
): WrittenConsentCommand {
  return {
    id: nextId(),
    expected_revision: 0,
    written_resolution_id: proposalId,
    proposal_revision: 1,
    target_id: targetId,
    kind: "consent",
    declared_at: "2027-06-21T10:00:00+09:00",
    form: "electronic",
    document: { attachment_id: nextId(), sha256: sha },
    note: null,
    ...extra,
  }
}

/** 議事録の閲覧の請求を受け付けた最初の版。 */
export function inspectionOf(
  meetingId: string,
  extra: Partial<ResolutionInspectionCommand> = {},
): ResolutionInspectionCommand {
  return {
    id: nextId(),
    expected_revision: 0,
    target: { type: "minutes", meeting_id: meetingId },
    requester: { type: "shareholder", name: "Example Requester" },
    kinds: ["inspection"],
    stated_reason: "To check the resolution on the budget",
    received_on: "2027-06-28",
    court_permission: null,
    status: "received",
    responded_on: null,
    refusal_reason: null,
    note: null,
    ...extra,
  }
}
