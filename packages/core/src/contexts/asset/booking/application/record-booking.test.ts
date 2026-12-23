import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordBooking } from "@open-base/core/asset/booking/application/record-booking"
import type { BookingEntity } from "@open-base/core/asset/booking/domain/entities/booking.entity"
import { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"

const command = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  facility_id: crypto.randomUUID(),
  starts_at: "2099-01-01T09:00:00.000Z",
  ends_at: "2099-01-01T10:00:00.000Z",
  status: "reserved",
  employeeId: crypto.randomUUID(),
  now: new Date("2027-01-10T00:00:00.000Z"),
} as const

function fake() {
  const saved = new Map<string, ReturnType<typeof BookingRepository.revisionOf>>()
  const deps = {
    bookingRepository: repositoryFake(BookingRepository, {
      load: async (_id: string, key: string) => {
        const replay = saved.get(key)
        return {
          replay: replay ? { snapshot: replay, revision: replay.expected_revision + 1 } : null,
          original: [...saved.values()].at(-1) ?? null,
        }
      },
      save: async (booking: BookingEntity, key: string) => {
        saved.set(key, BookingRepository.revisionOf(booking))
        return { id: booking.id, revision: booking.expectedRevision + 1 }
      },
    }),
  }
  return { deps, saved }
}

test("予約を受けられない施設は予約せず、予約済みなら施設が止まった後も取り消せる", async () => {
  const { deps, saved } = fake()
  const record = new RecordBooking(unitContext, deps)
  expect(
    await record.execute({ ...command, isFacilityAvailable: false, key: "first" }),
  ).toMatchObject({
    constructor: ConflictError,
    code: "booking_facility_unavailable",
  })
  expect(saved.size).toBe(0)
  await record.execute({ ...command, isFacilityAvailable: true, key: "first" })
  expect(
    await record.execute({
      ...command,
      expected_revision: 1,
      status: "cancelled",
      isFacilityAvailable: false,
      key: "second",
    }),
  ).toEqual({ id: command.id, revision: 2 })
})

test("同じ冪等キーの再送は、施設が止まった後も保存済みの版を返し、内容が違えば拒否する", async () => {
  const { deps, saved } = fake()
  const record = new RecordBooking(unitContext, deps)
  await record.execute({ ...command, isFacilityAvailable: true, key: "first" })
  expect(await record.execute({ ...command, isFacilityAvailable: false, key: "first" })).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await record.execute({
      ...command,
      ends_at: "2099-01-01T11:00:00.000Z",
      isFacilityAvailable: false,
      key: "first",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved.size).toBe(1)
})
