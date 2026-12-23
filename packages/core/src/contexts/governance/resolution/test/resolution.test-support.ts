import { ApplicationError } from "@open-base/core/lib/errors"
import { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import { MinutesEntity } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"
import { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import { FrozenReferencesValue } from "@open-base/core/governance/resolution/domain/values/frozen-references.value"
import { MeetingChangeValue } from "@open-base/core/governance/resolution/domain/values/meeting-change.value"
import type { MeetingResolutionValue } from "@open-base/core/governance/resolution/domain/values/meeting-resolution.value"
import { MinutesChangeValue } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import { MinutesSignatureValue } from "@open-base/core/governance/resolution/domain/values/minutes-signature.value"
import { WrittenResolutionValue } from "@open-base/core/governance/resolution/domain/values/written-resolution.value"
import { ResolutionArticlesValue } from "@open-base/core/governance/resolution/domain/values/resolution-articles.value"
import { WrittenConsentValue } from "@open-base/core/governance/resolution/domain/values/written-consent.value"
import type { ResolutionInspectionValue } from "@open-base/core/governance/resolution/domain/values/resolution-inspection.value"

type MeetingFields = ConstructorParameters<typeof MeetingChangeValue>[0]
type ResultFields = ConstructorParameters<typeof MeetingResolutionValue>[0]
type MinutesFields = ConstructorParameters<typeof MinutesChangeValue>[0]
type SignatureFields = ConstructorParameters<typeof MinutesSignatureValue>[0]
type WrittenFields = ConstructorParameters<typeof WrittenResolutionValue>[0]
type ConsentFields = ConstructorParameters<typeof WrittenConsentValue>[0]
type InspectionFields = ConstructorParameters<typeof ResolutionInspectionValue>[0]
type FrozenFields = ConstructorParameters<typeof FrozenReferencesValue>[0]

/** 固定した版の中で、提案した人を指す識別子。 */
export const proposerReferenceId = "00000000-0000-4000-8000-000000000000"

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
    { id: nextId(), kind: "director", officer_id: "officer-1", method: "in_person" },
    { id: nextId(), kind: "director", officer_id: "officer-2", method: "online" },
    { id: nextId(), kind: "auditor", officer_id: "officer-3", method: "in_person" },
  ] satisfies MeetingFields["attendees"]
}

/** 監査役会の出席者。監査役三人と、報告のために出席した台帳の外の取締役一人。 */
export function auditBoardAttendees() {
  return [
    { id: nextId(), kind: "auditor", officer_id: "officer-11", method: "in_person" },
    { id: nextId(), kind: "auditor", officer_id: "officer-12", method: "online" },
    { id: nextId(), kind: "auditor", officer_id: "officer-13", method: "in_person" },
    {
      id: nextId(),
      kind: "other",
      name: "Reporting director",
      capacity: "Director reporting to the audit board",
      method: "in_person",
    },
  ] satisfies MeetingFields["attendees"]
}

/** 開催した監査役会の最初の版。議題は監査の方針の決定と報告の二つ。 */
export function auditBoardMeetingOf(extra: Partial<MeetingFields> = {}): MeetingFields {
  return meetingOf({
    body: "audit_board",
    title: "Regular audit board meeting",
    attendees: auditBoardAttendees(),
    ...extra,
  })
}

/** 任期の識別子ごとの人物。指定が無ければ任期ごとに別の人物とし、従業員を兼ねない。 */
type FrozenHolders = Readonly<Record<string, string>>

/** 開催した取締役会の最初の版。議題は決議を求める議案と報告の二つ。 */
export function meetingOf(extra: Partial<MeetingFields> = {}): MeetingFields {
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

/** 任期を一つ固定した版。区分は出席者の区分と同じにする。 */
export function frozenOfficerOf(
  attendeeId: string,
  officerId: string,
  kind: FrozenFields["officers"][number]["kind"],
  holders: FrozenHolders = {},
): FrozenFields["officers"][number] {
  return {
    attendee_id: attendeeId,
    officer_id: officerId,
    officer_revision: 1,
    kind,
    holder_type: "person",
    person_id: holders[officerId] ?? `person-${officerId}`,
    employee_id: null,
    outside: false,
    starts_on: "2026-06-25",
    ended_on: null,
    representative: null,
    organization_revision: 1,
  }
}

/** 出席者に合わせて固定した版。 */
export function frozenOf(
  command: Pick<MeetingFields, "attendees">,
  shareholderRevision = 1,
  holders: FrozenHolders = {},
): FrozenFields {
  return {
    officers: command.attendees.flatMap((attendee): FrozenFields["officers"] =>
      "officer_id" in attendee
        ? [frozenOfficerOf(attendee.id, attendee.officer_id, attendee.kind, holders)]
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
export function meetingVersionOf(command: MeetingFields, revision = 1) {
  return new MeetingEntity({
    version: new MeetingChangeValue({ ...command, expected_revision: revision - 1 }),
    frozen: new FrozenReferencesValue(frozenOf(command)),
  })
}

/** 議題の結果。決議を求める議案は可決、報告は報告。 */
export function resolutionOf(
  meeting: MeetingFields,
  index: number,
  extra: Partial<ResultFields> = {},
): ResultFields {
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

/** 議事録の下書きの最初の版。作成者は最初の取締役で、取締役がいなければ持たない。 */
export function minutesOf(
  meeting: MeetingFields,
  extra: Partial<MinutesFields> = {},
): MinutesFields {
  return {
    meeting_id: meeting.id,
    expected_revision: 0,
    status: "draft",
    form: "electronic",
    proceedings: "The chair opened the meeting and the budget was approved.",
    statements: null,
    author_attendee_id:
      meeting.attendees.find((attendee) => attendee.kind === "director")?.id ?? null,
    notes: null,
    original: { attachment_id: nextId(), sha256: sha },
    correction_reason: null,
    ...extra,
  }
}

/** 議事録の版への署名の記録。 */
export function signatureOf(
  meeting: MeetingFields,
  attendeeId: string,
  minutesRevision: number,
  extra: Partial<SignatureFields> = {},
): SignatureFields {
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
export function writtenOf(extra: Partial<WrittenFields> = {}): WrittenFields {
  return {
    id: nextId(),
    expected_revision: 0,
    body: "board",
    proposed_on: "2027-06-20",
    proposer: { kind: "director", officer_id: "officer-1" },
    subject: "Open a branch office",
    content: "Open a branch office in Example City.",
    targets: [
      { id: nextId(), kind: "director", officer_id: "officer-1" },
      { id: nextId(), kind: "director", officer_id: "officer-2" },
    ],
    auditors: [{ id: nextId(), officer_id: "officer-3" }],
    status: "proposed",
    reason: "Proposed by the representative director",
    ...extra,
  }
}

/** 提案に合わせて固定した版。 */
export function writtenFrozenOf(command: WrittenFields, holders: FrozenHolders = {}): FrozenFields {
  const officers = [
    ...command.targets.flatMap((target) =>
      target.kind === "director"
        ? [frozenOfficerOf(target.id, target.officer_id, "director", holders)]
        : [],
    ),
    ...command.auditors.map((auditor) =>
      frozenOfficerOf(auditor.id, auditor.officer_id, "auditor", holders),
    ),
    ...(command.proposer.kind === "director"
      ? [frozenOfficerOf(proposerReferenceId, command.proposer.officer_id, "director", holders)]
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
            attendee_id: proposerReferenceId,
            shareholder_id: command.proposer.shareholder_id,
            shareholder_revision: 1,
          },
        ]
      : []),
  ]
  return { officers, shareholders }
}

/** 決議の省略への同意。 */
export function consentOf(
  proposalId: string,
  targetId: string,
  extra: Partial<ConsentFields> = {},
): ConsentFields {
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
  extra: Partial<InspectionFields> = {},
): InspectionFields {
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

/** 足せた記録。断られたら試験を失敗させる。 */
export function saved<T>(result: T | ApplicationError): T {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

/** 前の版に、送られた会議の版を足す。前の版が無ければ最初の版になる。 */
export function changeMeeting(
  previous: MeetingEntity | null,
  next: MeetingFields,
  context: Readonly<{ today: string; frozen: FrozenFields }>,
) {
  const command = new MeetingChangeValue(next)
  const facts = { today: context.today, frozen: new FrozenReferencesValue(context.frozen) }
  return previous ? previous.change(command, facts) : MeetingEntity.open(command, facts)
}

/** 前の版に、送られた議事録の版を足す。 */
export function changeMinutes(
  previous: MinutesEntity | null,
  next: MinutesFields,
  context: Omit<Parameters<typeof MinutesEntity.open>[1], "signatures"> &
    Readonly<{ signatures: readonly SignatureFields[] }>,
) {
  const command = new MinutesChangeValue(next)
  const facts = { ...context, signatures: context.signatures.map(signedOf) }
  return previous ? previous.change(command, facts) : MinutesEntity.open(command, facts)
}

/** 前の版に、送られた提案の版を足す。 */
export function changeWritten(
  previous: WrittenResolutionEntity | null,
  next: WrittenFields,
  context: Omit<Parameters<WrittenResolutionEntity["change"]>[1], "frozen" | "consents"> &
    Readonly<{ frozen: FrozenFields; consents: readonly ConsentFields[] }>,
) {
  const command = new WrittenResolutionValue(next)
  const facts = {
    ...context,
    frozen: new FrozenReferencesValue(context.frozen),
    consents: context.consents.map(consentedOf),
  }
  return previous ? previous.change(command, facts) : WrittenResolutionEntity.open(command, facts)
}

/** 記録した署名。 */
export const signedOf = (fields: SignatureFields) =>
  new MinutesSignatureEntity({ version: new MinutesSignatureValue(fields) })

/** 記録した意思表示。 */
export const consentedOf = (fields: ConsentFields) =>
  new WrittenConsentEntity({ version: new WrittenConsentValue(fields) })

/** 記録した定款の定めの版。取締役会の決議の省略を定めたもの。 */
export function articlesOf(
  revision: number,
  extra: Partial<ConstructorParameters<typeof ResolutionArticlesValue>[0]> = {},
) {
  return new ResolutionArticlesEntity({
    version: new ResolutionArticlesValue({
      expected_revision: revision - 1,
      board_written_resolution: true,
      effective_on: "2027-04-01",
      article_reference: "Article 25",
      document: null,
      reason: "Amended",
      ...extra,
    }),
  })
}
