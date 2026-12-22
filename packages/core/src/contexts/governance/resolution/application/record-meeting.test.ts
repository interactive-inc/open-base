import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { ResolutionOfficerAdapter } from "@open-base/core/governance/resolution/infrastructure/adapters/resolution-officer.adapter"
import { ReadShareholderRevisionsOn } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-revisions-on"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { expect, test } from "vitest"
import { RecordMeeting } from "@open-base/core/governance/resolution/application/record-meeting"
import type { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import {
  frozenOf,
  meetingOf,
  meetingVersionOf,
  nextId,
  today,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

/** 会議を読む偽物。保存したものを残す。 */
function meetings(
  state: {
    latest?: ReturnType<typeof meetingVersionOf>
    replay?: ReturnType<typeof meetingVersionOf>
  } = {},
) {
  const saved: MeetingEntity[] = []
  return {
    saved,
    load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
    save: async (entity: MeetingEntity) => {
      saved.push(entity)
      return { id: entity.id, revision: entity.baseRevision + 1 }
    },
  }
}

test("出席する取締役と監査役と株主を会議の日の版で固定する", async () => {
  const shareholderAttendee = {
    id: nextId(),
    kind: "shareholder" as const,
    shareholder_id: nextId(),
    method: "proxy" as const,
    proxy_name: "Example Proxy",
  }
  const meeting = meetingOf({ body: "shareholders" })
  const command = { ...meeting, attendees: [...meeting.attendees, shareholderAttendee] }
  const calls: Array<{ references: unknown; on: string }> = []
  const officerAdapter = repositoryFake(ResolutionOfficerAdapter, {
    freeze: async (officers, on) => {
      calls.push({ references: officers, on })
      return frozenOf(command, 4).officers
    },
  })
  const readShareholderRevisionsOn = repositoryFake(ReadShareholderRevisionsOn, {
    execute: async (props) => {
      calls.push({ references: props.ids, on: props.on })
      return new Map([[shareholderAttendee.shareholder_id, 4]])
    },
  })
  const store = meetings()
  expect(
    await new RecordMeeting(unitContext, {
      meetingsRepository: repositoryFake(MeetingRepository, store),
      officerAdapter,
      readShareholderRevisionsOn,
    }).execute({
      ...command,
      today,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual([
    {
      on: "2027-06-25",
      references: command.attendees.slice(0, 3).map((attendee) => ({
        attendee_id: attendee.id,
        officer_id: "officer_id" in attendee ? attendee.officer_id : "",
        kind: attendee.kind,
      })),
    },
    {
      on: "2027-06-25",
      references: [shareholderAttendee.shareholder_id],
    },
  ])
  expect(store.saved[0]!.frozen.shareholders[0]!.shareholder_revision).toBe(4)
})

test("固定できない相手は保存せずに理由を返し、再送は保存済みの版を返す", async () => {
  const command = meetingOf()
  const store = meetings()
  const missing = repositoryFake(ResolutionOfficerAdapter, {
    freeze: async () => new NotFoundError("resolution_officer_not_found"),
  })
  const never = async (): Promise<never> => {
    throw new Error("unexpected read")
  }
  const resolutionOfficerNotFound = await new RecordMeeting(unitContext, {
    meetingsRepository: repositoryFake(MeetingRepository, store),
    officerAdapter: missing,
    readShareholderRevisionsOn: repositoryFake(ReadShareholderRevisionsOn, { execute: never }),
  }).execute({
    ...command,
    today,
    key: "key",
  })
  expect(resolutionOfficerNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionOfficerNotFound).toMatchObject({ code: "resolution_officer_not_found" })
  expect(store.saved).toHaveLength(0)
  const replayed = meetings({ replay: meetingVersionOf(command) })
  expect(
    await new RecordMeeting(unitContext, {
      meetingsRepository: repositoryFake(MeetingRepository, replayed),
      officerAdapter: repositoryFake(ResolutionOfficerAdapter, { freeze: never }),
      readShareholderRevisionsOn: repositoryFake(ReadShareholderRevisionsOn, { execute: never }),
    }).execute({
      ...command,
      today,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordMeeting(unitContext, {
    meetingsRepository: repositoryFake(MeetingRepository, replayed),
    officerAdapter: repositoryFake(ResolutionOfficerAdapter, { freeze: never }),
    readShareholderRevisionsOn: repositoryFake(ReadShareholderRevisionsOn, { execute: never }),
  }).execute({ ...command, title: "Other", today, key: "key" })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
})
