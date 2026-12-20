import { expect, test } from "vitest"
import { saveCommittee } from "@open-base/core/safety/committee/application/save-committee"
import { saveCommitteeMeeting } from "@open-base/core/safety/committee/application/save-committee-meeting"
import type {
  Committee,
  CommitteeMeeting,
} from "@open-base/core/safety/committee/domain/committee-command"
import type { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import type { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import {
  committeeId,
  committeeOf,
  meetingOf,
  today,
} from "@open-base/core/safety/committee/domain/committee.test-support"

const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

function fake(state: { committee?: Committee; meeting?: CommitteeMeeting } = {}) {
  const saved: Array<readonly D1PreparedStatement[]> = []
  const committees = {
    load: async () => ({
      replay: null,
      state: state.committee ? { committee: state.committee, revision: 1 } : null,
    }),
    readState: async () => (state.committee ? { committee: state.committee, revision: 1 } : null),
    requireRevision: (id: string, revision: number) => guardOf(`committee:${id}:${revision}`),
    save: async (
      entity: CommitteeEntity,
      _key: string,
      references: readonly D1PreparedStatement[],
    ) => {
      saved.push(references)
      return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
    },
  }
  const meetings = {
    load: async () => ({
      replay: null,
      state: state.meeting ? { meeting: state.meeting, revision: 1 } : null,
    }),
    requireRevision: (id: string, revision: number) => guardOf(`meeting:${id}:${revision}`),
    save: async (
      entity: CommitteeMeetingEntity,
      _key: string,
      references: readonly D1PreparedStatement[],
    ) => {
      saved.push(references)
      return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
    },
  }
  return { context: { committees, meetings }, saved }
}

test("委員会は委員の在籍を同じバッチで確かめ、在籍しない委員がいれば拒否する", async () => {
  const { context, saved } = fake()
  expect(
    await saveCommittee(context, committeeOf(), "key", {
      checkEmployees: async () => [guardOf("employees")],
    }),
  ).toEqual({ id: committeeId, revision: 1 })
  expect(saved[0]).toEqual([guardOf("employees")])
  expect(
    await saveCommittee(fake().context, committeeOf(), "key", {
      checkEmployees: async () => "employee_not_found" as const,
    }),
  ).toBe("employee_not_found")
})

test("開催の記録は読んだ委員会の版を同じバッチで確かめ、無い委員会は拒否する", async () => {
  const { context, saved } = fake({ committee: committeeOf() })
  expect(await saveCommitteeMeeting(context, meetingOf(), "key", { today })).toEqual({
    id: meetingOf().id,
    revision: 1,
  })
  expect(saved[0]).toEqual([guardOf(`committee:${committeeId}:1`)])
  expect(await saveCommitteeMeeting(fake().context, meetingOf(), "key", { today })).toBe(
    "committee_not_found",
  )
  expect(
    await saveCommitteeMeeting(
      fake({ committee: committeeOf(), meeting: meetingOf() }).context,
      meetingOf(),
      "key",
      { today },
    ),
  ).toBe("catalog_write_conflict")
})
