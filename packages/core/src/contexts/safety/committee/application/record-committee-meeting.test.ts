import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"
import { CommitteeMeetingRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee-meeting.repository"
import { expect, test } from "vitest"
import { RecordCommittee } from "@open-base/core/safety/committee/application/record-committee"
import { RecordCommitteeMeeting } from "@open-base/core/safety/committee/application/record-committee-meeting"
import type { CommitteeChangeValue } from "@open-base/core/safety/committee/domain/values/committee-change.value"
import type { CommitteeMeetingChangeValue } from "@open-base/core/safety/committee/domain/values/committee-meeting-change.value"
import type { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import type { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import {
  committeeId,
  committeeOf,
  meetingOf,
  today,
} from "@open-base/core/safety/committee/test/committee.test-support"

function fake(
  state: {
    committee?: Readonly<CommitteeChangeValue>
    meeting?: Readonly<CommitteeMeetingChangeValue>
  } = {},
) {
  const saved: string[] = []
  const committees = {
    load: async () => ({
      replay: null,
      state: state.committee ? { committee: state.committee, revision: 1 } : null,
    }),
    readState: async () => (state.committee ? { committee: state.committee, revision: 1 } : null),
    save: async (entity: CommitteeEntity) => {
      saved.push(entity.id)
      return { id: entity.id, revision: entity.baseRevision + 1 }
    },
  }
  const meetings = {
    load: async () => ({
      replay: null,
      state: state.meeting ? { meeting: state.meeting, revision: 1 } : null,
    }),
    save: async (entity: CommitteeMeetingEntity) => {
      saved.push(entity.id)
      return { id: entity.id, revision: entity.baseRevision + 1 }
    },
  }
  return {
    context: {
      committeesRepository: repositoryFake(CommitteeRepository, committees),
      meetingsRepository: repositoryFake(CommitteeMeetingRepository, meetings),
    },
    saved,
  }
}

test("委員会は委員の在籍を確かめ、在籍しない委員がいれば拒否する", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordCommittee(unitContext, context).execute({
      ...committeeOf(),
      key: "key",
      areEmployeesActive: true,
    }),
  ).toEqual({ id: committeeId, revision: 1 })
  expect(saved).toEqual([committeeId])
  expect(
    await new RecordCommittee(unitContext, fake().context).execute({
      ...committeeOf(),
      key: "key",
      areEmployeesActive: false,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
})

test("開催の記録は委員会を確かめて残し、無い委員会は拒否する", async () => {
  const { context, saved } = fake({ committee: committeeOf() })
  expect(
    await new RecordCommitteeMeeting(unitContext, context).execute({
      ...meetingOf(),
      key: "key",
      context: { today },
    }),
  ).toEqual({
    id: meetingOf().id,
    revision: 1,
  })
  expect(saved).toEqual([meetingOf().id])
  expect(
    await new RecordCommitteeMeeting(unitContext, fake().context).execute({
      ...meetingOf(),
      key: "key",
      context: { today },
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "committee_not_found" })
  expect(
    await new RecordCommitteeMeeting(
      unitContext,
      fake({ committee: committeeOf(), meeting: meetingOf() }).context,
    ).execute({ ...meetingOf(), key: "key", context: { today } }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})
