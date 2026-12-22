import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { type MinutesChangeValue } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import { expect, test } from "vitest"
import {
  MinutesEntity,
  type MinutesContext,
  type MinutesVersion,
} from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import {
  auditBoardMeetingOf,
  meetingOf,
  meetingVersionOf,
  minutesOf,
  signatureOf,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

const meeting = meetingOf()
const results = meeting.agenda.map((item) => ({ agenda_item_id: item.id, revision: 1 }))
const base: MinutesContext = {
  meeting: meetingVersionOf(meeting),
  resolutions: results,
  signatures: [],
  decidedByHuman: true,
}

/** 版を足し、保存した版として返す。 */
function save(
  previous: MinutesVersion | null,
  command: Readonly<MinutesChangeValue>,
  context = base,
) {
  const next = MinutesEntity.change(previous, command, context)
  if (next instanceof ApplicationError) {
    throw next
  }
  return {
    revision: (previous?.revision ?? 0) + 1,
    snapshot: {
      meeting_revision: next.meetingRevision,
      resolution_revisions: next.resolutionRevisions,
      corrects_revision: next.correctsRevision,
      meeting_id: next.meetingId,
      expected_revision: next.baseRevision,
      status: next.status,
      form: next.form,
      proceedings: next.proceedings,
      statements: next.statements,
      author_attendee_id: next.authorAttendeeId,
      notes: next.notes,
      original: next.original,
      correction_reason: next.correctionReason,
    },
  }
}

const signed = (revision: number) =>
  meeting.attendees.map((attendee) => signatureOf(meeting, attendee.id, revision))

test("取締役会の議事録は、確定する下書きの版に出席した取締役と監査役の全員の検証できた署名がそろうまで確定しない", () => {
  const draft = save(null, minutesOf(meeting))
  const confirm = {
    ...minutesOf(meeting),
    original: draft.snapshot.original,
    expected_revision: 1,
    status: "confirmed" as const,
  }
  const resolutionMinutesSignaturesMissing = MinutesEntity.change(draft, confirm, base)
  expect(resolutionMinutesSignaturesMissing).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesSignaturesMissing).toMatchObject({
    code: "resolution_minutes_signatures_missing",
  })
  const two = signed(1).slice(0, 2)
  const resolutionMinutesSignaturesMissing2 = MinutesEntity.change(draft, confirm, {
    ...base,
    signatures: two,
  })
  expect(resolutionMinutesSignaturesMissing2).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesSignaturesMissing2).toMatchObject({
    code: "resolution_minutes_signatures_missing",
  })
  // 別の版への署名は数えない。
  const resolutionMinutesSignaturesMissing3 = MinutesEntity.change(draft, confirm, {
    ...base,
    signatures: signed(2),
  })
  expect(resolutionMinutesSignaturesMissing3).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesSignaturesMissing3).toMatchObject({
    code: "resolution_minutes_signatures_missing",
  })
  // 同じ人の後の記録の検証が失敗なら、署名が無いものとして扱う。
  const failed = signatureOf(meeting, meeting.attendees[2]!.id, 1, {
    verification: { ...signed(1)[2]!.verification, outcome: "failed" },
  })
  const resolutionMinutesSignaturesMissing4 = MinutesEntity.change(draft, confirm, {
    ...base,
    signatures: [...signed(1), failed],
  })
  expect(resolutionMinutesSignaturesMissing4).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesSignaturesMissing4).toMatchObject({
    code: "resolution_minutes_signatures_missing",
  })
  const resolutionHumanDecisionRequired = MinutesEntity.change(draft, confirm, {
    ...base,
    signatures: signed(1),
    decidedByHuman: false,
  })
  expect(resolutionHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(resolutionHumanDecisionRequired).toMatchObject({
    code: "resolution_human_decision_required",
  })
  const confirmed = MinutesEntity.change(draft, confirm, { ...base, signatures: signed(1) })
  expect(confirmed).toBeInstanceOf(MinutesEntity)
  if (confirmed instanceof ApplicationError) {
    return
  }
  expect(confirmed.resolutionRevisions).toHaveLength(2)
})

test("確定は下書きと同じ内容で、会議の版と議題ごとの結果の版が下書きのときから変わらず、すべての議題に結果があるときだけ行う", () => {
  const shareholders = meetingOf({ body: "shareholders" })
  const context = {
    ...base,
    meeting: meetingVersionOf(shareholders),
    resolutions: shareholders.agenda.map((item) => ({ agenda_item_id: item.id, revision: 1 })),
  }
  const command = minutesOf(shareholders)
  const draft = save(null, command, context)
  const confirm = { ...command, expected_revision: 1, status: "confirmed" as const }
  const resolutionMinutesDraftRequired = MinutesEntity.change(
    null,
    { ...confirm, expected_revision: 0 },
    context,
  )
  expect(resolutionMinutesDraftRequired).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesDraftRequired).toMatchObject({
    code: "resolution_minutes_draft_required",
  })
  const resolutionMinutesContentChanged = MinutesEntity.change(
    draft,
    { ...confirm, proceedings: "Changed" },
    context,
  )
  expect(resolutionMinutesContentChanged).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesContentChanged).toMatchObject({
    code: "resolution_minutes_content_changed",
  })
  const resolutionMinutesMeetingChanged = MinutesEntity.change(draft, confirm, {
    ...context,
    meeting: meetingVersionOf(shareholders, 2),
  })
  expect(resolutionMinutesMeetingChanged).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesMeetingChanged).toMatchObject({
    code: "resolution_minutes_meeting_changed",
  })
  const resolutionMinutesResultsMissing = MinutesEntity.change(draft, confirm, {
    ...context,
    resolutions: context.resolutions.slice(0, 1),
  })
  expect(resolutionMinutesResultsMissing).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesResultsMissing).toMatchObject({
    code: "resolution_minutes_results_missing",
  })
  const resolutionMinutesResultsChanged = MinutesEntity.change(draft, confirm, {
    ...context,
    resolutions: context.resolutions.map((item) => ({ ...item, revision: 2 })),
  })
  expect(resolutionMinutesResultsChanged).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesResultsChanged).toMatchObject({
    code: "resolution_minutes_results_changed",
  })
  // 株主総会の議事録は署名を求めない。
  expect(MinutesEntity.change(draft, confirm, context)).toBeInstanceOf(MinutesEntity)
})

test("確定した版の後は理由を付けた訂正の下書きだけを足し、訂正する版を指して、確定まで理由を変えない", () => {
  const shareholders = meetingOf({ body: "shareholders" })
  const context = {
    ...base,
    meeting: meetingVersionOf(shareholders),
    resolutions: shareholders.agenda.map((item) => ({ agenda_item_id: item.id, revision: 1 })),
  }
  const command = minutesOf(shareholders)
  const resolutionMinutesCorrectionInvalid = MinutesEntity.change(
    null,
    { ...command, correction_reason: "Typo" },
    context,
  )
  expect(resolutionMinutesCorrectionInvalid).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesCorrectionInvalid).toMatchObject({
    code: "resolution_minutes_correction_invalid",
  })
  const draft = save(null, command, context)
  const confirmed = save(draft, { ...command, expected_revision: 1, status: "confirmed" }, context)
  const resolutionMinutesCorrectionInvalid2 = MinutesEntity.change(
    confirmed,
    { ...command, expected_revision: 2 },
    context,
  )
  expect(resolutionMinutesCorrectionInvalid2).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesCorrectionInvalid2).toMatchObject({
    code: "resolution_minutes_correction_invalid",
  })
  const resolutionMinutesCorrectionInvalid3 = MinutesEntity.change(
    confirmed,
    { ...command, expected_revision: 2, status: "confirmed", correction_reason: "Typo" },
    context,
  )
  expect(resolutionMinutesCorrectionInvalid3).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesCorrectionInvalid3).toMatchObject({
    code: "resolution_minutes_correction_invalid",
  })
  const correction = {
    ...command,
    expected_revision: 2,
    proceedings: "Corrected",
    correction_reason: "Typo",
  }
  const corrected = save(confirmed, correction, context)
  expect(corrected.snapshot.corrects_revision).toBe(2)
  const resolutionMinutesCorrectionInvalid4 = MinutesEntity.change(
    corrected,
    { ...correction, expected_revision: 3, correction_reason: "Other" },
    context,
  )
  expect(resolutionMinutesCorrectionInvalid4).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesCorrectionInvalid4).toMatchObject({
    code: "resolution_minutes_correction_invalid",
  })
  const again = MinutesEntity.change(
    corrected,
    { ...correction, expected_revision: 3, status: "confirmed" },
    context,
  )
  if (again instanceof ApplicationError) {
    throw again
  }
  expect(again.correctsRevision).toBe(2)
})

test("議事録の作成者は出席した取締役に限り、開催した会議にだけ議事録を作る", () => {
  const resolutionMinutesAuthorInvalid = MinutesEntity.change(
    null,
    minutesOf(meeting, { author_attendee_id: meeting.attendees[2]!.id }),
    base,
  )
  expect(resolutionMinutesAuthorInvalid).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesAuthorInvalid).toMatchObject({
    code: "resolution_minutes_author_invalid",
  })
  const resolutionMeetingNotHeld = MinutesEntity.change(null, minutesOf(meeting), {
    ...base,
    meeting: meetingVersionOf({ ...meeting, status: "scheduled", closed_at: null }),
  })
  expect(resolutionMeetingNotHeld).toBeInstanceOf(ConflictError)
  expect(resolutionMeetingNotHeld).toMatchObject({ code: "resolution_meeting_not_held" })
  const resolutionMeetingNotFound = MinutesEntity.change(null, minutesOf(meeting), {
    ...base,
    meeting: null,
  })
  expect(resolutionMeetingNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionMeetingNotFound).toMatchObject({ code: "resolution_meeting_not_found" })
  const resolutionMinutesRevisionConflict = MinutesEntity.change(
    null,
    minutesOf(meeting, { expected_revision: 1 }),
    base,
  )
  expect(resolutionMinutesRevisionConflict).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesRevisionConflict).toMatchObject({
    code: "resolution_minutes_revision_conflict",
  })
})

test("監査役会の議事録は、確定する下書きの版に出席した監査役の全員の検証できた署名がそろうまで確定せず、作成した取締役を持たない", () => {
  const audit = auditBoardMeetingOf()
  const context: MinutesContext = {
    ...base,
    meeting: meetingVersionOf(audit),
    resolutions: audit.agenda.map((item) => ({ agenda_item_id: item.id, revision: 1 })),
  }
  const auditors = audit.attendees.filter((attendee) => attendee.kind === "auditor")
  const reporter = audit.attendees.find((attendee) => attendee.kind === "other")!
  const resolutionMinutesAuthorInvalid = MinutesEntity.change(
    null,
    minutesOf(audit, { author_attendee_id: auditors[0]!.id }),
    context,
  )
  expect(resolutionMinutesAuthorInvalid).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesAuthorInvalid).toMatchObject({
    code: "resolution_minutes_author_invalid",
  })
  const resolutionMinutesAuthorInvalid2 = MinutesEntity.change(
    null,
    minutesOf(audit, { author_attendee_id: reporter.id }),
    context,
  )
  expect(resolutionMinutesAuthorInvalid2).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesAuthorInvalid2).toMatchObject({
    code: "resolution_minutes_author_invalid",
  })
  const command = minutesOf(audit, { author_attendee_id: null })
  const draft = save(null, command, context)
  const confirm = { ...command, expected_revision: 1, status: "confirmed" as const }
  const signatures = auditors.map((auditor) => signatureOf(audit, auditor.id, 1))
  const resolutionMinutesSignaturesMissing = MinutesEntity.change(draft, confirm, context)
  expect(resolutionMinutesSignaturesMissing).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesSignaturesMissing).toMatchObject({
    code: "resolution_minutes_signatures_missing",
  })
  const resolutionMinutesSignaturesMissing2 = MinutesEntity.change(draft, confirm, {
    ...context,
    signatures: signatures.slice(0, 2),
  })
  expect(resolutionMinutesSignaturesMissing2).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesSignaturesMissing2).toMatchObject({
    code: "resolution_minutes_signatures_missing",
  })
  // 報告のために出席した台帳の外の人は署名を求めない。
  expect(MinutesEntity.change(draft, confirm, { ...context, signatures })).toBeInstanceOf(
    MinutesEntity,
  )
})
