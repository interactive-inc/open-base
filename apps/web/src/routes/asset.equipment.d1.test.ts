import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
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
  const inspection = { on: "2026-01-05", result: "present", note: null }
  expect(
    (await call(path, { ...winner, action: "inspect", expected_revision: 2, inspection })).status,
  ).toBe(200)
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
      { status: "retired", inspected_at: expect.any(String), inspection },
      { status: "available" },
      { status: "repair" },
      { status: "available" },
      { status: "lent", inspection },
      { holder_id: winner.holder_id, inspection: null },
      { status: "available" },
    ],
  })
  const facility = { ...item, id: crypto.randomUUID(), kind: "facility", tag: "ROOM-1" }
  expect((await call(path, facility)).status).toBe(200)
  expect(
    (await call(path, { ...loan, id: facility.id, kind: "facility", tag: facility.tag })).status,
  ).toBe(409)
})

test("置き場所の分からない備品を、返す日を決めずに貸し出し、どちらも null で返し、名前と番号で探せる", async () => {
  const { fixture, call } = await employedApiFixture("/", "equipment", [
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
    name: "Laptop",
    location: null,
    holder_id: null,
    due_on: null,
  }
  const loan = {
    ...item,
    expected_revision: 1,
    action: "lend",
    holder_id: fixture.people[2]!.employeeId,
  }
  expect((await call(path, { ...item, location: "" })).status).toBe(400)
  expect((await call(path, { ...item, location: undefined })).status).toBe(400)
  expect((await call(path, item)).status).toBe(200)
  expect((await call(path, loan)).status).toBe(200)
  const search = async (text: string) =>
    (await (await call(`${path}?search=${text}`)).json()) as { data: unknown[] }
  for (const text of ["laptop", "unit"]) {
    expect(await search(text)).toMatchObject({
      data: [{ id: item.id, status: "lent", location: null, due_on: null }],
    })
  }
  expect((await search("office")).data).toEqual([])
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

type Unit = ReturnType<typeof facilityOf>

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

test("点検で確かめた日と結果を残し、現物の無い備品を、見つかるか廃棄するまで一覧で絞れる", async () => {
  const { call } = await employedApiFixture("/", "equipment", ["equipment:read", "equipment:write"])
  const path = "asset/equipment"
  // 会社の日付は、UTCの15時に次の日へ変わる。
  const send = (record: object, now = "2027-04-01T14:59:59Z", key = crypto.randomUUID()) =>
    call(path, record, key, undefined, undefined, undefined, now)
  const found = async (result: string) => {
    const body: { data: { tag: string }[] } = await (
      await call(`${path}?inspection_result=${result}`)
    ).json()
    return body.data.map((unit) => unit.tag).sort()
  }
  const [lost, broken, kept] = ["UNIT-1", "UNIT-2", "UNIT-3"].map((tag) => ({
    ...facilityOf(),
    kind: "equipment",
    tag,
  })) as [Unit, Unit, Unit]
  for (const unit of [lost, broken, kept]) {
    expect((await send(unit)).status).toBe(200)
  }
  expect(await found("present")).toEqual([])
  expect((await call(`${path}?inspection_result=lost`)).status).toBe(400)

  const pending = async (filter = "") => {
    const response = await call(`${path}?not_inspected_since=2027-04-01${filter}`)
    const body: { data: { tag: string }[] } = await response.json()
    return body.data.map((row) => row.tag)
  }
  expect((await pending()).length).toBe(3)
  expect((await pending("&limit=2&offset=2")).length).toBe(1)
  expect((await call(`${path}?not_inspected_since=2027-02-30`)).status).toBe(400)
  const missing = { on: "2027-04-01", result: "missing", note: "Not on the shelf" }
  const present = { on: "2027-03-31", result: "present", note: null }
  const check = (unit: Unit, expected_revision: number, inspection: object) => ({
    ...unit,
    expected_revision,
    action: "inspect",
    inspection,
  })
  for (const invalid of [
    { inspection: undefined },
    { action: "amend" },
    { inspection: { ...missing, result: "lost" } },
    { inspection: { ...missing, on: "2027-02-30" } },
    { inspection: { on: missing.on, result: missing.result } },
  ]) {
    expect((await send({ ...check(lost, 1, missing), ...invalid })).status).toBe(400)
  }

  // 確かめた日は、会社の今日より後にしない。
  const next = check(lost, 1, { ...missing, on: "2027-04-02" })
  const early = await send(next)
  expect(early.status).toBe(409)
  expect(await early.text()).toContain("asset_inspected_in_future")
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    const saved = await send(next, "2027-04-01T15:00:00Z", key)
    expect(await saved.json()).toEqual({ id: lost.id, revision: 2 })
  }
  const reused = await send(check(lost, 1, present), undefined, key)
  expect(reused.status).toBe(409)
  expect(await reused.text()).toContain("idempotency_key_reused")

  // 同じ備品を二人が同時に点検したら、片方だけを残す。
  const both = await Promise.all([1, 2].map(() => send(check(kept, 1, present))))
  expect(both.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409])
  expect((await send(check(broken, 1, { ...missing, result: "damaged" }))).status).toBe(200)
  expect(await found("missing")).toEqual(["UNIT-1"])
  expect(await found("damaged")).toEqual(["UNIT-2"])
  expect(await found("present")).toEqual(["UNIT-3"])
  expect(await pending()).toEqual(["UNIT-3"])
  expect(await pending("&inspection_result=present")).toEqual(["UNIT-3"])
  expect(await pending("&inspection_result=damaged")).toEqual([])

  // 後の版にも最後の点検の結果を残す。見つかった備品と廃棄した備品は出なくなる。
  expect(
    (await send({ ...lost, expected_revision: 2, action: "amend", location: "Warehouse" })).status,
  ).toBe(200)
  expect((await send(check(kept, 2, missing))).status).toBe(200)
  expect(await found("missing")).toEqual(["UNIT-1", "UNIT-3"])
  const oldKey = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect((await send(check(kept, 3, present), undefined, oldKey)).status).toBe(200)
  }
  expect(await found("missing")).toEqual(["UNIT-1", "UNIT-3"])
  const lend = { ...kept, action: "lend", expected_revision: 4, holder_id: crypto.randomUUID() }
  const denied = await send(lend)
  expect(await denied.text()).toContain("asset_missing")
  expect(await (await call(path + "?id=" + kept.id)).json()).toMatchObject({
    data: [{ inspection: missing, recorded_inspection: present }],
  })
  expect((await send(check(kept, 4, { ...present, on: missing.on }))).status).toBe(200)
  expect(await found("missing")).toEqual(["UNIT-1"])
  expect(
    (await send({ ...lost, expected_revision: 3, action: "retire", location: "Warehouse" })).status,
  ).toBe(200)
  expect(await found("missing")).toEqual([])
  expect(await (await call(`${path}?id=${lost.id}&history=true`)).json()).toMatchObject({
    data: [
      { revision: 4, status: "retired", inspection: next.inspection },
      { revision: 3, action: "amend", inspection: next.inspection },
      { revision: 2, action: "inspect", status: "available", inspection: next.inspection },
      { revision: 1, action: "register", inspected_at: null, inspection: null },
    ],
  })
})

test("変更の権限が無い人は点検を記録できず、予約も備品も消せない", async () => {
  const { call, remove } = await deletion(["equipment:read", "booking:read"])
  const inspection = { on: "2026-01-05", result: "missing", note: null }
  expect(
    (
      await call("asset/equipment", {
        ...facilityOf(),
        expected_revision: 1,
        action: "inspect",
        inspection,
      })
    ).status,
  ).toBe(403)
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

test("施設の付替えと停止の保存順を入れ替えても予約を失わない", async () => {
  const { db, call, fixture } = await deletion()
  for (const stopFirst of [true, false]) {
    const a = { ...facilityOf(), tag: stopFirst ? "A1" : "A2" }
    const b = { ...facilityOf(), tag: stopFirst ? "B1" : "B2" }
    for (const room of [a, b]) {
      expect((await call("asset/equipment", room)).status).toBe(200)
    }
    const original = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      facility_id: a.id,
      status: "reserved",
      starts_at: "2099-01-01T00:00:00.000Z",
      ends_at: "2099-01-01T01:00:00.000Z",
    }
    expect((await call("asset/bookings", original)).status).toBe(200)
    const transfer = () =>
      call("asset/bookings", { ...original, expected_revision: 1, facility_id: b.id })
    const stop = () => call("asset/equipment", { ...b, expected_revision: 1, action: "repair" })
    fixture.context.env.DB = interruptLocalD1(
      db,
      stopFirst
        ? /insert into "booking_catalog_revisions"/i
        : /insert into "equipment_catalog_revisions"/i,
      async () => {
        expect((await (stopFirst ? stop() : transfer())).status).toBe(200)
      },
    )
    try {
      const result = await (stopFirst ? transfer() : stop())
      expect(result.status, await result.clone().text()).toBe(409)
    } finally {
      fixture.context.env.DB = db
    }
    expect(await (await call("asset/bookings?id=" + original.id)).json()).toMatchObject({
      data: [{ facility_id: stopFirst ? a.id : b.id, status: "reserved" }],
    })
  }
})
