import { test, expect } from "vitest"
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
  for (const member of [recipient, other])
    await db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), member.accountId, role)
      .run()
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
