import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ConflictError } from "@open-base/core/lib/errors"
import { RecordMeeting } from "@open-base/core/talent/meeting/application/record-meeting"
import { MeetingEntity } from "@open-base/core/talent/meeting/domain/entities/meeting.entity"
import { MeetingChangeValue } from "@open-base/core/talent/meeting/domain/values/meeting-change.value"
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
  const recorded = new MeetingEntity({
    version: new MeetingChangeValue(meeting),
    employeeId,
  })
  const useCase = new RecordMeeting(unitContext, {
    meetingRepository: repositoryFake(MeetingRepository, {
      load: async () => ({
        replay: isRecorded ? recorded : null,
        latest: null,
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
