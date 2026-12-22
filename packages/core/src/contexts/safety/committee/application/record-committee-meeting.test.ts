import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"
import { CommitteeMeetingRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee-meeting.repository"
import { expect, test } from "vitest"
import { RecordCommittee } from "@open-base/core/safety/committee/application/record-committee"
import { RecordCommitteeMeeting } from "@open-base/core/safety/committee/application/record-committee-meeting"
import type {
  CommitteeChangeValue,
  CommitteeMeeting,
} from "@open-base/core/safety/committee/domain/values/committee-change.value"
import type { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import type { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import {
  committeeId,
  committeeOf,
  meetingOf,
  today,
} from "@open-base/core/safety/committee/test/committee.test-support"

const guardOf = (name: string) => fakeWriteEffect({ name })

function fake(
  state: { committee?: Readonly<CommitteeChangeValue>; meeting?: CommitteeMeeting } = {},
) {
  const saved: Array<readonly object[]> = []
  const committees = {
    load: async () => ({
      replay: null,
      state: state.committee ? { committee: state.committee, revision: 1 } : null,
    }),
    readState: async () => (state.committee ? { committee: state.committee, revision: 1 } : null),
    requireRevision: (id: string, revision: number) => guardOf(`committee:${id}:${revision}`),
    save: async (entity: CommitteeEntity, _key: string, references: readonly object[]) => {
      saved.push(references)
      return { id: entity.id, revision: entity.baseRevision + 1 }
    },
  }
  const meetings = {
    load: async () => ({
      replay: null,
      state: state.meeting ? { meeting: state.meeting, revision: 1 } : null,
    }),
    requireRevision: (id: string, revision: number) => guardOf(`meeting:${id}:${revision}`),
    save: async (entity: CommitteeMeetingEntity, _key: string, references: readonly object[]) => {
      saved.push(references)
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

test("委員会は委員の在籍を同じバッチで確かめ、在籍しない委員がいれば拒否する", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordCommittee(unitContext, {
      ...context,
      checkEmployees: async () => [guardOf("employees")],
    }).execute({ ...committeeOf(), key: "key" }),
  ).toEqual({ id: committeeId, revision: 1 })
  expect(saved[0]).toEqual([guardOf("employees")])
  expect(
    await new RecordCommittee(unitContext, {
      ...fake().context,
      checkEmployees: async () => new NotFoundError("employee_not_found"),
    }).execute({ ...committeeOf(), key: "key" }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
})

test("開催の記録は読んだ委員会の版を同じバッチで確かめ、無い委員会は拒否する", async () => {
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
  expect(saved[0]).toEqual([guardOf(`committee:${committeeId}:1`)])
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
