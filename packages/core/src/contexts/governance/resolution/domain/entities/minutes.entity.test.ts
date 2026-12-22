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
  if (typeof next === "string") throw new Error(next)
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
  expect(MinutesEntity.change(draft, confirm, base)).toBe("resolution_minutes_signatures_missing")
  const two = signed(1).slice(0, 2)
  expect(MinutesEntity.change(draft, confirm, { ...base, signatures: two })).toBe(
    "resolution_minutes_signatures_missing",
  )
  // 別の版への署名は数えない。
  expect(MinutesEntity.change(draft, confirm, { ...base, signatures: signed(2) })).toBe(
    "resolution_minutes_signatures_missing",
  )
  // 同じ人の後の記録の検証が失敗なら、署名が無いものとして扱う。
  const failed = signatureOf(meeting, meeting.attendees[2]!.id, 1, {
    verification: { ...signed(1)[2]!.verification, outcome: "failed" },
  })
  expect(
    MinutesEntity.change(draft, confirm, { ...base, signatures: [...signed(1), failed] }),
  ).toBe("resolution_minutes_signatures_missing")
  expect(
    MinutesEntity.change(draft, confirm, { ...base, signatures: signed(1), decidedByHuman: false }),
  ).toBe("resolution_human_decision_required")
  const confirmed = MinutesEntity.change(draft, confirm, { ...base, signatures: signed(1) })
  expect(confirmed).toBeInstanceOf(MinutesEntity)
  if (typeof confirmed === "string") return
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
  expect(MinutesEntity.change(null, { ...confirm, expected_revision: 0 }, context)).toBe(
    "resolution_minutes_draft_required",
  )
  expect(MinutesEntity.change(draft, { ...confirm, proceedings: "Changed" }, context)).toBe(
    "resolution_minutes_content_changed",
  )
  expect(
    MinutesEntity.change(draft, confirm, {
      ...context,
      meeting: meetingVersionOf(shareholders, 2),
    }),
  ).toBe("resolution_minutes_meeting_changed")
  expect(
    MinutesEntity.change(draft, confirm, {
      ...context,
      resolutions: context.resolutions.slice(0, 1),
    }),
  ).toBe("resolution_minutes_results_missing")
  expect(
    MinutesEntity.change(draft, confirm, {
      ...context,
      resolutions: context.resolutions.map((item) => ({ ...item, revision: 2 })),
    }),
  ).toBe("resolution_minutes_results_changed")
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
  expect(MinutesEntity.change(null, { ...command, correction_reason: "Typo" }, context)).toBe(
    "resolution_minutes_correction_invalid",
  )
  const draft = save(null, command, context)
  const confirmed = save(draft, { ...command, expected_revision: 1, status: "confirmed" }, context)
  expect(MinutesEntity.change(confirmed, { ...command, expected_revision: 2 }, context)).toBe(
    "resolution_minutes_correction_invalid",
  )
  expect(
    MinutesEntity.change(
      confirmed,
      { ...command, expected_revision: 2, status: "confirmed", correction_reason: "Typo" },
      context,
    ),
  ).toBe("resolution_minutes_correction_invalid")
  const correction = {
    ...command,
    expected_revision: 2,
    proceedings: "Corrected",
    correction_reason: "Typo",
  }
  const corrected = save(confirmed, correction, context)
  expect(corrected.snapshot.corrects_revision).toBe(2)
  expect(
    MinutesEntity.change(
      corrected,
      { ...correction, expected_revision: 3, correction_reason: "Other" },
      context,
    ),
  ).toBe("resolution_minutes_correction_invalid")
  const again = MinutesEntity.change(
    corrected,
    { ...correction, expected_revision: 3, status: "confirmed" },
    context,
  )
  if (typeof again === "string") throw new Error(again)
  expect(again.correctsRevision).toBe(2)
})

test("議事録の作成者は出席した取締役に限り、開催した会議にだけ議事録を作る", () => {
  expect(
    MinutesEntity.change(
      null,
      minutesOf(meeting, { author_attendee_id: meeting.attendees[2]!.id }),
      base,
    ),
  ).toBe("resolution_minutes_author_invalid")
  expect(
    MinutesEntity.change(null, minutesOf(meeting), {
      ...base,
      meeting: meetingVersionOf({ ...meeting, status: "scheduled", closed_at: null }),
    }),
  ).toBe("resolution_meeting_not_held")
  expect(MinutesEntity.change(null, minutesOf(meeting), { ...base, meeting: null })).toBe(
    "resolution_meeting_not_found",
  )
  expect(MinutesEntity.change(null, minutesOf(meeting, { expected_revision: 1 }), base)).toBe(
    "resolution_minutes_revision_conflict",
  )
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
  expect(
    MinutesEntity.change(null, minutesOf(audit, { author_attendee_id: auditors[0]!.id }), context),
  ).toBe("resolution_minutes_author_invalid")
  expect(
    MinutesEntity.change(null, minutesOf(audit, { author_attendee_id: reporter.id }), context),
  ).toBe("resolution_minutes_author_invalid")
  const command = minutesOf(audit, { author_attendee_id: null })
  const draft = save(null, command, context)
  const confirm = { ...command, expected_revision: 1, status: "confirmed" as const }
  const signatures = auditors.map((auditor) => signatureOf(audit, auditor.id, 1))
  expect(MinutesEntity.change(draft, confirm, context)).toBe(
    "resolution_minutes_signatures_missing",
  )
  expect(
    MinutesEntity.change(draft, confirm, { ...context, signatures: signatures.slice(0, 2) }),
  ).toBe("resolution_minutes_signatures_missing")
  // 報告のために出席した台帳の外の人は署名を求めない。
  expect(MinutesEntity.change(draft, confirm, { ...context, signatures })).toBeInstanceOf(
    MinutesEntity,
  )
})
