import { expect, test } from "vitest"
import { saveMeeting } from "@open-base/core/governance/resolution/application/save-meeting"
import type { ResolutionFreeze } from "@open-base/core/governance/resolution/domain/resolution-references"
import type { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import {
  frozenOf,
  meetingOf,
  meetingVersionOf,
  nextId,
  today,
} from "@open-base/core/governance/resolution/domain/resolution.test-support"

/** 会議を読む偽物。保存したものと、同じバッチに並べた文を残す。 */
function meetings(
  state: {
    latest?: ReturnType<typeof meetingVersionOf>
    replay?: ReturnType<typeof meetingVersionOf>
  } = {},
) {
  const saved: Array<{ entity: MeetingEntity; statements: readonly unknown[] }> = []
  return {
    saved,
    load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
    save: async (
      entity: MeetingEntity,
      _key: string,
      statements: readonly D1PreparedStatement[],
    ) => {
      saved.push({ entity, statements })
      return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
    },
  }
}

test("出席する取締役と監査役と株主を会議の日の版で固定し、固定の文を保存と同じバッチに並べる", async () => {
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
  const statement = {} as D1PreparedStatement
  const freeze: ResolutionFreeze = async (references, on) => {
    calls.push({ references, on })
    return { frozen: frozenOf(command, 4), statements: [statement] }
  }
  const store = meetings()
  expect(await saveMeeting({ meetings: store }, command, "key", { today, freeze })).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual([
    {
      on: "2027-06-25",
      references: {
        officers: command.attendees.slice(0, 3).map((attendee) => ({
          attendee_id: attendee.id,
          office_assignment_id:
            "office_assignment_id" in attendee ? attendee.office_assignment_id : "",
        })),
        shareholders: [
          {
            attendee_id: shareholderAttendee.id,
            shareholder_id: shareholderAttendee.shareholder_id,
          },
        ],
      },
    },
  ])
  expect(store.saved[0]!.statements).toEqual([statement])
  expect(store.saved[0]!.entity.snapshot.frozen.shareholders[0]!.shareholder_revision).toBe(4)
})

test("固定できない相手は保存せずに理由を返し、再送は保存済みの版を返す", async () => {
  const command = meetingOf()
  const store = meetings()
  const missing: ResolutionFreeze = async () => "resolution_office_assignment_not_found"
  expect(await saveMeeting({ meetings: store }, command, "key", { today, freeze: missing })).toBe(
    "resolution_office_assignment_not_found",
  )
  expect(store.saved).toHaveLength(0)
  const replayed = meetings({ replay: meetingVersionOf(command) })
  const never: ResolutionFreeze = async () => {
    throw new Error("a replay does not read again")
  }
  expect(
    await saveMeeting({ meetings: replayed }, command, "key", { today, freeze: never }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await saveMeeting({ meetings: replayed }, { ...command, title: "Other" }, "key", {
      today,
      freeze: never,
    }),
  ).toBe("idempotency_key_reused")
})
