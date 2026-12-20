import { expect, test } from "vitest"
import { saveMinutes } from "@open-base/core/governance/resolution/application/save-minutes"
import { MinutesEntity } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import {
  meetingOf,
  meetingVersionOf,
  minutesOf,
  signatureOf,
} from "@open-base/core/governance/resolution/domain/resolution.test-support"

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
  if (typeof draft === "string") throw new Error(draft)
  let reads = 0
  const signed = meeting.attendees.map((attendee) => ({
    ...signatureOf(meeting, attendee.id, 1),
    actor_account_id: "account",
    recorded_at: "2027-06-28T01:00:00.000Z",
  }))
  const context = (signatures: typeof signed) => ({
    minutes: {
      load: async () => ({ replay: null, latest: { revision: 1, snapshot: draft.snapshot } }),
      save: async (entity: MinutesEntity) => ({ id: entity.snapshot.meeting_id, revision: 2 }),
    },
    meetings: { readLatest: async () => version },
    resolutions,
    signatures: {
      readFor: async () => {
        reads += 1
        return signatures
      },
    },
  })
  const confirm = { ...command, expected_revision: 1, status: "confirmed" as const }
  expect(
    await saveMinutes(context([]), { ...command, expected_revision: 1 }, "key", {
      decidedByHuman: true,
    }),
  ).toEqual({
    id: meeting.id,
    revision: 2,
  })
  expect(reads).toBe(0)
  expect(
    await saveMinutes(context(signed.slice(1)), confirm, "key", { decidedByHuman: true }),
  ).toBe("resolution_minutes_signatures_missing")
  expect(await saveMinutes(context(signed), confirm, "key", { decidedByHuman: false })).toBe(
    "resolution_human_decision_required",
  )
  expect(await saveMinutes(context(signed), confirm, "key", { decidedByHuman: true })).toEqual({
    id: meeting.id,
    revision: 2,
  })
  expect(reads).toBe(3)
})
