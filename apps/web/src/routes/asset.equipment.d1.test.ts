import { test, expect } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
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
  for (let i = 0; i < 2; i++) {
    expect((await call(path, retire, key)).status).toBe(200)
  }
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

test("施設予約の重複を防ぎ、予約のある施設の停止と停止した施設の予約を断り、隣接時間帯を許可する", async () => {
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
  const refused = await call(path, repair)
  expect(refused.status).toBe(409)
  expect(await refused.text()).toContain("asset_facility_booked")
  for (const reservation of [booked, next]) {
    expect(
      (await call(reservations, { ...reservation, expected_revision: 1, status: "cancelled" }))
        .status,
    ).toBe(200)
  }
  const earlier = { ...slot, id: crypto.randomUUID() }
  const key = crypto.randomUUID()
  expect((await call(reservations, earlier, key)).status).toBe(200)
  expect(
    (await call(reservations, { ...earlier, expected_revision: 1, status: "cancelled" })).status,
  ).toBe(200)
  expect((await call(path, repair)).status).toBe(200)
  const late = await call(reservations, { ...slot, id: crypto.randomUUID() })
  expect(late.status).toBe(409)
  expect(await late.text()).toContain("booking_facility_unavailable")
  // 施設が止まった後も、保存済みの予約の再送は同じ版を返す。
  const replayed = await call(reservations, earlier, key)
  expect(replayed.status).toBe(200)
  expect(await replayed.json()).toEqual({ id: earlier.id, revision: 1 })
})

const writer = ["equipment:read", "equipment:write", "booking:read", "booking:write"]

async function deletion(permissions = writer) {
  const setup = await employedApiFixture("/", "equipment,booking", permissions, 0)
  const other = setup.fixture.people[1]!
  await setup.db
    .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
    .bind(crypto.randomUUID(), other.accountId, setup.role)
    .run()
  const remove = (path: string, revision: number, as = setup.person) =>
    setup.call(
      `${path}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      as,
      undefined,
      {},
      "DELETE",
    )
  return { ...setup, other, remove }
}

const facilityOf = () => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  tag: "ROOM-9",
  kind: "facility",
  action: "register",
  name: "Room",
  location: "Office",
  holder_id: null,
  due_on: null,
})

test("予約した本人は始まった後も理由を省いて予約を直せ、他の人も読んだ版で全ての版ごと消せる", async () => {
  const { call, db, other, remove } = await deletion()
  const room = facilityOf()
  expect((await call("asset/equipment", room)).status).toBe(200)
  const slot = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    facility_id: room.id,
    starts_at: "2099-01-01T09:00:00.000Z",
    ends_at: "2099-01-01T10:00:00.000Z",
    status: "reserved",
  }
  const bookings = "asset/bookings"
  expect((await call(bookings, slot)).status).toBe(200)
  // 開始の後に時刻を延ばす。重なりは他の予約とだけ比べる。
  const started = "2099-01-01T09:30:00.000Z"
  const extended = { ...slot, expected_revision: 1, ends_at: "2099-01-01T11:00:00.000Z" }
  expect(
    (await call(bookings, extended, undefined, undefined, undefined, undefined, started)).status,
  ).toBe(200)
  const overlapping = {
    ...slot,
    id: crypto.randomUUID(),
    starts_at: "2099-01-01T10:30:00.000Z",
    ends_at: "2099-01-01T12:00:00.000Z",
  }
  expect((await call(bookings, overlapping)).status).toBe(409)
  const cancelled = { ...extended, expected_revision: 2, status: "cancelled" }
  expect((await call(bookings, cancelled)).status).toBe(200)
  expect((await call(bookings, overlapping)).status).toBe(200)
  // 取り消した予約を予約し直すときも、重なりを確かめる。
  expect(
    (await call(bookings, { ...cancelled, expected_revision: 3, status: "reserved" })).status,
  ).toBe(409)

  const path = `${bookings}/${slot.id}`
  const stale = await remove(path, 2)
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("booking_revision_conflict")
  const removed = await remove(path, 3, other)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: slot.id, deleted_revisions: 3 })
  expect(await (await call(`${bookings}?id=${slot.id}&history=true`)).json()).toMatchObject({
    data: [],
  })
  expect((await remove(path, 3)).status).toBe(404)
  expect(await countAuditEvents(db, "booking.record.deleted", slot.id)).toBe(0)
})

test("備品は理由を省いて直せ、予約が指す施設は消さず、指さなくなれば読んだ版で消して管理番号を使い直せる", async () => {
  const { call, db, remove } = await deletion()
  const room = facilityOf()
  expect((await call("asset/equipment", room)).status).toBe(200)
  expect(
    (
      await call("asset/equipment", {
        ...room,
        expected_revision: 1,
        action: "amend",
        name: "Hall",
      })
    ).status,
  ).toBe(200)
  const slot = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    facility_id: room.id,
    starts_at: "2099-01-01T09:00:00.000Z",
    ends_at: "2099-01-01T10:00:00.000Z",
    status: "reserved",
  }
  expect((await call("asset/bookings", slot)).status).toBe(200)
  expect(
    (await call("asset/bookings", { ...slot, expected_revision: 1, status: "cancelled" })).status,
  ).toBe(200)

  const path = `asset/equipment/${room.id}`
  expect((await remove(path, 1)).status).toBe(409)
  // 取り消した予約でも、施設を指す間は消さない。
  const referenced = await remove(path, 2)
  expect(referenced.status).toBe(409)
  expect(await referenced.text()).toContain("asset_referenced")
  expect(await countAuditEvents(db, "asset.record.deleted", room.id)).toBe(0)
  expect((await remove(`asset/bookings/${slot.id}`, 2)).status).toBe(200)
  const removed = await remove(path, 2)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: room.id, deleted_revisions: 2 })
  expect((await remove(path, 2)).status).toBe(404)
  expect(await countAuditEvents(db, "asset.record.deleted", room.id)).toBe(0)
  expect((await call("asset/equipment", { ...room, id: crypto.randomUUID() })).status).toBe(200)
})

test("変更の権限が無い人は予約も備品も消せない", async () => {
  const { remove } = await deletion(["equipment:read", "booking:read"])
  for (const path of ["asset/bookings", "asset/equipment"]) {
    expect((await remove(`${path}/${crypto.randomUUID()}`, 1)).status).toBe(403)
  }
})

test("日時として読めない施設予約は400で断る", async () => {
  const { call } = await employedApiFixture("/", "equipment,booking", ["booking:write"])
  for (const starts_at of ["abc", "", "2099-13-45T00:00:00.000Z"]) {
    const slot = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      facility_id: crypto.randomUUID(),
      starts_at,
      ends_at: "2099-01-01T10:00:00.000Z",
      status: "reserved",
    }
    expect((await call("asset/bookings", slot)).status, starts_at).toBe(400)
  }
})
