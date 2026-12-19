import { test, expect } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

test("備品の貸与、棚卸し、返却、修理、廃棄と履歴", async () => {
  const { fixture, call } = await employedApiFixture("/", "equipment,booking", [
    "equipment:read",
    "equipment:write",
  ])
  const path = "asset/equipment"
  const item = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    tag: "UNIT-1",
    kind: "equipment",
    action: "register",
    name: "Display",
    location: "Office",
    holder_id: null,
    due_on: null,
    reason: "New",
  }
  expect((await call(path, item, undefined, "none")).status).toBe(404)
  expect((await call(path, item)).status).toBe(200)
  expect((await call(path, { ...item, id: crypto.randomUUID() })).status).toBe(409)
  const loan = {
    ...item,
    action: "lend",
    holder_id: fixture.people[0]!.employeeId,
    due_on: "2099-01-01",
    expected_revision: 1,
  }
  expect((await call(path, { ...loan, holder_id: crypto.randomUUID() })).status).toBe(409)
  const requests = [loan, { ...loan, holder_id: fixture.people[2]!.employeeId }]
  const responses = await Promise.all(requests.map((body) => call(path, body)))
  expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  const winner = requests[responses.findIndex((r) => r.status === 200)]!
  expect((await call(path, { ...item, action: "retire", expected_revision: 2 })).status).toBe(409)
  expect((await call(path, { ...winner, action: "inspect", expected_revision: 2 })).status).toBe(
    200,
  )
  expect((await call(path, { ...item, action: "return", expected_revision: 3 })).status).toBe(200)
  expect((await call(path, { ...item, action: "repair", expected_revision: 4 })).status).toBe(200)
  expect((await call(path, { ...loan, expected_revision: 5 })).status).toBe(409)
  expect((await call(path, { ...item, action: "restore", expected_revision: 5 })).status).toBe(200)
  const key = crypto.randomUUID()
  const retire = { ...item, action: "retire", expected_revision: 6 }
  for (let i = 0; i < 2; i++) expect((await call(path, retire, key)).status).toBe(200)
  expect((await call(path, { ...item, action: "amend", expected_revision: 7 })).status).toBe(409)
  expect(await (await call(path + "?id=" + item.id + "&history=true")).json()).toMatchObject({
    data: [
      { status: "retired", inspected_at: expect.any(String) },
      { status: "available" },
      { status: "repair" },
      { status: "available" },
      { status: "lent" },
      { holder_id: winner.holder_id },
      { status: "available" },
    ],
  })
  const facility = { ...item, id: crypto.randomUUID(), kind: "facility", tag: "ROOM-1" }
  expect((await call(path, facility)).status).toBe(200)
  expect(
    (await call(path, { ...loan, id: facility.id, kind: "facility", tag: facility.tag })).status,
  ).toBe(409)
})

test("施設予約の重複と停止の競合を防ぎ、隣接時間帯を許可する", async () => {
  const { call } = await employedApiFixture("/", "equipment,booking", [
    "equipment:read",
    "equipment:write",
    "booking:read",
    "booking:write",
  ])
  const path = "asset/equipment",
    reservations = "asset/bookings"
  const room = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    tag: "ROOM-1",
    kind: "facility",
    action: "register",
    name: "Room",
    location: "Office",
    holder_id: null,
    due_on: null,
    reason: "New",
  }
  expect((await call(path, room)).status).toBe(200)
  const slot = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    facility_id: room.id,
    starts_at: "2099-01-01T09:00:00.000Z",
    ends_at: "2099-01-01T10:00:00.000Z",
    reason: "Meeting",
    status: "reserved",
  }
  const candidates = [
    slot,
    { ...slot, id: crypto.randomUUID(), starts_at: "2099-01-01T09:30:00.000Z" },
  ]
  const results = await Promise.all(candidates.map((value) => call(reservations, value)))
  expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  const booked = candidates[results.findIndex((r) => r.status === 200)]!
  const next = {
    ...slot,
    id: crypto.randomUUID(),
    starts_at: slot.ends_at,
    ends_at: "2099-01-01T11:00:00.000Z",
  }
  expect((await call(reservations, next)).status).toBe(200)
  const repair = { ...room, expected_revision: 1, action: "repair" }
  expect((await call(path, repair)).status).toBe(409)
  for (const reservation of [booked, next]) {
    expect(
      (await call(reservations, { ...reservation, expected_revision: 1, status: "cancelled" }))
        .status,
    ).toBe(200)
  }
  const race = await Promise.all([
    call(path, repair),
    call(reservations, { ...slot, id: crypto.randomUUID() }),
  ])
  expect(race.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
})
