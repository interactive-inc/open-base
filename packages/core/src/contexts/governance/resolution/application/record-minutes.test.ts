import { ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"
import { expect, test } from "vitest"
import { RecordMinutes } from "@open-base/core/governance/resolution/application/record-minutes"
import { MinutesEntity } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import {
  meetingOf,
  meetingVersionOf,
  minutesOf,
  signatureOf,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

const meeting = meetingOf()
const version = meetingVersionOf(meeting)
const resolutions = {
  readLatestFor: async () =>
    meeting.agenda.map((item) => ({
      revision: 1,
      snapshot: {
        agenda_item_id: item.id,
        meeting_id: meeting.id,
        expected_revision: 0,
        result: item.kind === "report" ? ("reported" as const) : ("adopted" as const),
        votes: null,
        special_interest_attendee_ids: [],
        summary: null,
        reason: "Recorded",
        meeting_revision: 1,
      },
    })),
}

test("確定のときだけ署名を読み、取締役会では全員の署名がそろってから確定する", async () => {
  const command = minutesOf(meeting)
  const draft = MinutesEntity.change(null, command, {
    meeting: version,
    resolutions: meeting.agenda.map((item) => ({ agenda_item_id: item.id, revision: 1 })),
    signatures: [],
    decidedByHuman: true,
  })
  if (draft instanceof ApplicationError) {
    throw draft
  }
  let reads = 0
  const signed = meeting.attendees.map((attendee) => ({
    ...signatureOf(meeting, attendee.id, 1),
    actor_account_id: "account",
    recorded_at: "2027-06-28T01:00:00.000Z",
  }))
  const context = (signatures: typeof signed) => ({
    minutesRepository: repositoryFake(MinutesRepository, {
      load: async () => ({
        replay: null,
        latest: {
          revision: 1,
          snapshot: {
            meeting_revision: draft.meetingRevision,
            resolution_revisions: draft.resolutionRevisions,
            corrects_revision: draft.correctsRevision,
            meeting_id: draft.meetingId,
            expected_revision: draft.baseRevision,
            status: draft.status,
            form: draft.form,
            proceedings: draft.proceedings,
            statements: draft.statements,
            author_attendee_id: draft.authorAttendeeId,
            notes: draft.notes,
            original: draft.original,
            correction_reason: draft.correctionReason,
          },
        },
      }),
      save: async (entity: MinutesEntity) => ({ id: entity.meetingId, revision: 2 }),
    }),
    meetingsRepository: repositoryFake(MeetingRepository, { readLatest: async () => version }),
    resolutionsRepository: repositoryFake(MeetingResolutionRepository, resolutions),
    signaturesRepository: repositoryFake(MinutesSignatureRepository, {
      readFor: async () => {
        reads += 1
        return signatures
      },
    }),
  })
  const confirm = { ...command, expected_revision: 1, status: "confirmed" as const }
  expect(
    await new RecordMinutes(unitContext, context([])).execute({
      ...command,
      expected_revision: 1,
      key: "key",
      decidedByHuman: true,
    }),
  ).toEqual({
    id: meeting.id,
    revision: 2,
  })
  expect(reads).toBe(0)
  const resolutionMinutesSignaturesMissing = await new RecordMinutes(
    unitContext,
    context(signed.slice(1)),
  ).execute({
    ...confirm,
    key: "key",
    decidedByHuman: true,
  })
  expect(resolutionMinutesSignaturesMissing).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesSignaturesMissing).toMatchObject({
    code: "resolution_minutes_signatures_missing",
  })
  const resolutionHumanDecisionRequired = await new RecordMinutes(
    unitContext,
    context(signed),
  ).execute({
    ...confirm,
    key: "key",
    decidedByHuman: false,
  })
  expect(resolutionHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(resolutionHumanDecisionRequired).toMatchObject({
    code: "resolution_human_decision_required",
  })
  expect(
    await new RecordMinutes(unitContext, context(signed)).execute({
      ...confirm,
      key: "key",
      decidedByHuman: true,
    }),
  ).toEqual({
    id: meeting.id,
    revision: 2,
  })
  expect(reads).toBe(3)
})
