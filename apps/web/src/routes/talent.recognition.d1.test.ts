import { test, expect } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { employedApiFixture } from "@tests/employed-api"

test("称賛の枠は競合時も守られ、贈り手だけが取り消せる", async () => {
  const { fixture, db, role, person, call } = await employedApiFixture(
    "/",
    "recognition",
    ["recognition:read", "recognition:write"],
    0,
  )
  const recipient = fixture.people[1]!,
    other = fixture.people[2]!
  for (const member of [recipient, other]) {
    await db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), member.accountId, role)
      .run()
  }
  const path = "talent/recognition"
  const gift = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    status: "given",
    recipient_id: recipient.employeeId,
    message: "Thank you",
    points: 60,
    reason: "Help",
  }
  const key = crypto.randomUUID()
  expect((await call(path, { ...gift, recipient_id: person.employeeId })).status).toBe(409)
  expect((await call(path, { ...gift, recipient_id: crypto.randomUUID() })).status).toBe(409)
  expect((await call(path, { ...gift, sender_id: recipient.employeeId })).status).toBe(400)
  const gifts = [gift, { ...gift, id: crypto.randomUUID() }]
  const results = await Promise.all(gifts.map((item) => call(path, item, item.id)))
  expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  const winner = gifts[results.findIndex((r) => r.status === 200)]!
  expect((await call(path, winner, winner.id)).status).toBe(200)
  expect((await call(path, { ...winner, points: 10 }, winner.id)).status).toBe(409)
  const cancel = { ...winner, status: "cancelled", expected_revision: 1, reason: "Mistake" }
  expect((await call(path, cancel, key, undefined, undefined, recipient)).status).toBe(409)
  const visible = async (asPerson: typeof person) =>
    (
      await call(
        path + "?history=true&search=thank&id=" + winner.id,
        undefined,
        undefined,
        undefined,
        undefined,
        asPerson,
      )
    ).json()
  expect(await visible(other)).toMatchObject({ data: [] })
  expect(await visible(recipient)).toMatchObject({
    data: [{ sender_id: person.employeeId, points: 60 }],
  })
  expect((await call(path, cancel, key)).status).toBe(200)
  expect((await call(path, cancel, key)).status).toBe(200)
  expect((await call(path, { ...gift, id: crypto.randomUUID(), points: 100 })).status).toBe(200)
  expect((await call(path, { ...gift, id: crypto.randomUUID(), points: 1 })).status).toBe(409)
})

test("送った人だけが読んだ版で称賛を消せ、消した点は枠に戻る", async () => {
  const { fixture, db, role, call } = await employedApiFixture(
    "/",
    "recognition",
    ["recognition:read", "recognition:write"],
    0,
  )
  const recipient = fixture.people[1]!
  await db
    .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
    .bind(crypto.randomUUID(), recipient.accountId, role)
    .run()
  const path = "talent/recognition"
  const remove = (id: string, revision: number, asPerson = fixture.people[0]!) =>
    call(
      `${path}/${id}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      asPerson,
      undefined,
      {},
      "DELETE",
    )
  // 理由を省いても送れる。
  const gift = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    status: "given",
    recipient_id: recipient.employeeId,
    message: "Thank you",
    points: 100,
  }
  expect((await call(path, gift)).status).toBe(200)
  expect((await call(path, { ...gift, id: crypto.randomUUID(), points: 1 })).status).toBe(409)
  expect((await remove(gift.id, 1, recipient)).status).toBe(404)
  expect((await remove(gift.id, 2)).status).toBe(409)
  const removed = await remove(gift.id, 1)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: gift.id, deleted_revisions: 1 })
  expect((await remove(gift.id, 1)).status).toBe(404)
  expect(await countAuditEvents(db, "recognition.record.deleted", gift.id)).toBe(0)
  expect((await call(path, { ...gift, id: crypto.randomUUID() })).status).toBe(200)
})

test("称賛の変更権限が無い人は消せない", async () => {
  const { call } = await employedApiFixture("/", "recognition", ["recognition:read"], 0)
  const response = await call(
    `talent/recognition/${crypto.randomUUID()}?expected_revision=1`,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {},
    "DELETE",
  )
  expect(response.status).toBe(403)
})

test("日本時間の月初9時に枠が替わり、前月の取消は当月の残りを増やさない", async () => {
  const { fixture, call } = await employedApiFixture(
    "/",
    "recognition",
    ["recognition:read", "recognition:write"],
    0,
  )
  const path = "talent/recognition"
  const send = (now: string, body?: unknown) =>
    call(path, body, undefined, undefined, undefined, undefined, now)
  const gift = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    status: "given",
    recipient_id: fixture.people[1]!.employeeId,
    message: "Thanks",
    points: 100,
  }
  const before = "2030-01-31T23:59:59.999Z",
    after = "2030-02-01T00:00:00.000Z"
  expect((await send(before, gift)).status).toBe(200)
  expect(await (await send(before)).json()).toMatchObject({
    allowance: { month: "2030-01", remaining: 0 },
  })
  expect(await (await send(after)).json()).toMatchObject({
    allowance: { month: "2030-02", remaining: 100 },
  })
  expect((await send(after, { ...gift, id: crypto.randomUUID(), points: 30 })).status).toBe(200)
  expect((await send(after, { ...gift, expected_revision: 1, status: "cancelled" })).status).toBe(
    200,
  )
  expect(await (await send(after)).json()).toMatchObject({
    allowance: { month: "2030-02", remaining: 70 },
  })
})
