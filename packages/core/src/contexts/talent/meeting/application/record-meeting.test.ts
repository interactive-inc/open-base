import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ConflictError } from "@open-base/core/lib/errors"
import { RecordMeeting } from "@open-base/core/talent/meeting/application/record-meeting"
import type { MeetingEntity } from "@open-base/core/talent/meeting/domain/entities/meeting.entity"
import { MeetingRepository } from "@open-base/core/talent/meeting/infrastructure/repositories/meeting.repository"
import { expect, test } from "vitest"

const employeeId = crypto.randomUUID()
const meeting = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Weekly",
  partner_id: crypto.randomUUID(),
  action: "schedule" as const,
  starts_at: "2027-01-02T00:00:00.000Z",
  ends_at: "2027-01-02T01:00:00.000Z",
  notes: null,
  follow_up: null,
}
const session = { key: "key", employeeId, now: new Date("2027-01-01T00:00:00Z") }

function fake(isRecorded: boolean) {
  const saved: MeetingEntity[] = []
  const recorded = {
    revision: 1,
    snapshot: {
      id: meeting.id,
      expected_revision: 0,
      employee_id: employeeId,
      command: meeting,
      name: meeting.name,
      partner_id: meeting.partner_id,
      status: "scheduled" as const,
    },
  }
  const useCase = new RecordMeeting(unitContext, {
    meetingRepository: repositoryFake(MeetingRepository, {
      load: async () => ({
        replay: isRecorded ? recorded : null,
        previous: null,
        recordedAt: undefined,
      }),
      save: async (entity: MeetingEntity) => {
        saved.push(entity)
        return { id: entity.id, revision: 1 }
      },
    }),
  })
  return { saved, useCase }
}

test("在籍しない相手との予定は保存しない", async () => {
  const absent = fake(false)
  const refused = await absent.useCase.execute({ ...meeting, ...session, isPartnerActive: false })
  expect(refused).toBeInstanceOf(ConflictError)
  expect(refused).toMatchObject({ code: "participant_unavailable" })
  expect(absent.saved).toEqual([])
  const present = fake(false)
  await present.useCase.execute({ ...meeting, ...session, isPartnerActive: true })
  expect(present.saved).toHaveLength(1)
})

test("相手が退職した後も、同じ冪等キーの再送は保存した版を返す", async () => {
  const resent = fake(true)
  expect(await resent.useCase.execute({ ...meeting, ...session, isPartnerActive: false })).toEqual({
    id: meeting.id,
    revision: 1,
  })
  expect(
    await resent.useCase.execute({
      ...meeting,
      ...session,
      name: "Other",
      isPartnerActive: true,
    }),
  ).toMatchObject({ code: "idempotency_key_reused" })
  expect(resent.saved).toEqual([])
})
