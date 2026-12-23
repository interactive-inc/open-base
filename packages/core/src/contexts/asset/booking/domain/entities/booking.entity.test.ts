import { expect, test } from "vitest"
import { BookingEntity } from "@open-base/core/asset/booking/domain/entities/booking.entity"
import { BookingChangeValue } from "@open-base/core/asset/booking/domain/values/booking-change.value"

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

type Fields = ConstructorParameters<typeof BookingChangeValue>[0]

const versionOf = (extra: Partial<Fields> = {}) => new BookingChangeValue({ ...booking, ...extra })

const open = (extra: Partial<Fields> = {}) =>
  BookingEntity.open(versionOf(extra), { employeeId: owner, now })

test("新しい予約は未来に始まる予約中の版で始め、理由は省ける", () => {
  expect(open()).toMatchObject({ version: booking, reservedBy: owner, revision: 1 })
  expect(open()?.version.reason).toBeUndefined()
  expect(open({ starts_at: "2027-04-10T09:00:00.000Z" })).toBeNull()
  expect(open({ status: "cancelled" })).toBeNull()
  expect(open({ ends_at: booking.starts_at })).toBeNull()
  expect(open({ expected_revision: 1 })).toBeNull()
})

test("予約した本人は始まった後も時刻と施設を直し、取り消して予約し直せる", () => {
  const extended = open()!.change(
    versionOf({ expected_revision: 1, ends_at: "2027-04-10T12:00:00.000Z" }),
    { employeeId: owner },
  )
  expect(extended?.version.ends_at).toBe("2027-04-10T12:00:00.000Z")
  const cancelled = extended!.change(versionOf({ expected_revision: 2, status: "cancelled" }), {
    employeeId: owner,
  })
  expect(cancelled?.version.status).toBe("cancelled")
  const moved = cancelled!.change(
    versionOf({ expected_revision: 3, facility_id: crypto.randomUUID(), reason: "Moved" }),
    { employeeId: owner },
  )
  expect(moved?.version).toMatchObject({ status: "reserved", reason: "Moved" })
})

test("他の人の予約と、読んだ版が最新でない変更は断る", () => {
  const first = open()!
  const next = { expected_revision: 1 }
  expect(first.change(versionOf(next), { employeeId: crypto.randomUUID() })).toBeNull()
  expect(first.change(versionOf({ expected_revision: 2 }), { employeeId: owner })).toBeNull()
  expect(
    first.change(versionOf({ ...next, id: crypto.randomUUID() }), { employeeId: owner }),
  ).toBeNull()
  expect(
    first.change(versionOf({ ...next, ends_at: booking.starts_at }), { employeeId: owner }),
  ).toBeNull()
})
