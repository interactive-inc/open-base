import { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"
import { expect, test } from "vitest"
import { BookingEntity } from "@open-base/core/asset/booking/domain/entities/booking.entity"

const owner = crypto.randomUUID()
const now = new Date("2027-04-10T09:30:00.000Z")
const booking = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  facility_id: crypto.randomUUID(),
  starts_at: "2027-04-10T10:00:00.000Z",
  ends_at: "2027-04-10T11:00:00.000Z",
  status: "reserved" as const,
}

test("新しい予約は未来に始まる予約中の版で始め、理由は省ける", () => {
  expect(BookingRepository.revisionOf(BookingEntity.change(null, booking, owner, now)!)).toEqual({
    ...booking,
    reserved_by: owner,
  })
  expect(
    BookingEntity.change(null, { ...booking, starts_at: "2027-04-10T09:00:00.000Z" }, owner, now),
  ).toBeNull()
  expect(BookingEntity.change(null, { ...booking, status: "cancelled" }, owner, now)).toBeNull()
  expect(
    BookingEntity.change(null, { ...booking, ends_at: booking.starts_at }, owner, now),
  ).toBeNull()
})

test("予約した本人は始まった後も時刻と施設を直し、取り消して予約し直せる", () => {
  const first = BookingRepository.revisionOf(BookingEntity.change(null, booking, owner, now)!)
  const later = new Date("2027-04-10T10:30:00.000Z")
  const extended = BookingEntity.change(
    first,
    { ...booking, expected_revision: 1, ends_at: "2027-04-10T12:00:00.000Z" },
    owner,
    later,
  )
  expect(extended?.endsAt).toBe("2027-04-10T12:00:00.000Z")
  const cancelled = BookingEntity.change(
    BookingRepository.revisionOf(extended!),
    { ...booking, expected_revision: 2, status: "cancelled" },
    owner,
    later,
  )
  expect(cancelled?.status).toBe("cancelled")
  const moved = BookingEntity.change(
    BookingRepository.revisionOf(cancelled!),
    { ...booking, expected_revision: 3, facility_id: crypto.randomUUID(), reason: "Moved" },
    owner,
    later,
  )
  expect(BookingRepository.revisionOf(moved!)).toMatchObject({
    status: "reserved",
    reason: "Moved",
  })
})

test("他の人の予約と、読んだ版が最新でない変更は断る", () => {
  const first = BookingRepository.revisionOf(BookingEntity.change(null, booking, owner, now)!)
  expect(
    BookingEntity.change(first, { ...booking, expected_revision: 1 }, crypto.randomUUID(), now),
  ).toBeNull()
  expect(BookingEntity.change(first, { ...booking, expected_revision: 2 }, owner, now)).toBeNull()
  expect(
    BookingEntity.change(
      first,
      { ...booking, id: crypto.randomUUID(), expected_revision: 1 },
      owner,
      now,
    ),
  ).toBeNull()
})
