import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

test("面接申出なしの長時間勤務者の実績版を固定し、本人通知、産業医提供、取消を分ける", async () => {
  const { call, db, grant, fixture, person } = await employedApiFixture(
    "/",
    "shift",
    ["shift:read", "shift:read:all", "shift:write"],
    0,
  )
  const employee_id = person.employeeId
  const now = new Date(fixture.context.env.NOW).toISOString()
  const path = "attendance/shifts/notices"
  const send = (data?: unknown, key = crypto.randomUUID(), url = path) =>
    call(url, data, key, undefined, undefined, undefined, now)
  expect((await send()).status).toBe(403)
  await grant("org:manage").run()
  const shifts = Array.from({ length: 22 }, () => ({ id: crypto.randomUUID(), revision: 1 }))
  const seed = (index: number, id: string, revision: number, status: string) => {
    const business_date = "2024-01-" + String(index + 1).padStart(2, "0")
    const row = {
      id,
      employee_id,
      expected_revision: revision - 1,
      business_date,
      time_zone: "Asia/Tokyo",
      status,
      pending: null,
      starts_at: business_date + "T00:00:00.000Z",
      ends_at: business_date + "T12:00:00.000Z",
      worked_ms: 12 * 3600000,
    }
    return db
      .prepare("INSERT INTO shift_catalog_revisions VALUES(?,?,?,'record',?,?,?)")
      .bind(id, revision, person.accountId, crypto.randomUUID(), now, JSON.stringify(row))
  }
  await db.batch(shifts.map((item, index) => seed(index, item.id, 1, "closed")))
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    employee_id,
    month: "2024-01",
    shifts,
    employee_notice: null,
    physician_provision: null,
    status: "recorded",
    reason: "calculated",
  }
  const refused = await send({ ...record, shifts: shifts.slice(1) })
  expect(refused.status, await refused.clone().text()).toBe(409)
  const key = crypto.randomUUID()
  const saved = await send(record, key)
  expect(saved.status, await saved.clone().text()).toBe(200)
  expect((await send({ ...record, id: crypto.randomUUID() })).status).toBe(409)
  const summary = await send(
    undefined,
    undefined,
    path + "?self=true&employee_id=" + fixture.people[2]!.employeeId,
  )
  expect(summary.status).toBe(400)
  const self = await call(
    path + "?self=true",
    undefined,
    undefined,
    undefined,
    undefined,
    person,
    now,
  )
  const excess = ((264 * 7 - 31 * 40) * 3600000) / 7
  expect(await self.json()).toMatchObject({ data: [{ health_excess_ms: excess, id: record.id }] })
  const failed = {
    ...record,
    expected_revision: 1,
    reason: "delivery",
    employee_notice: {
      at: now,
      evidence_id: crypto.randomUUID(),
      outcome: "failed",
      channel: "electronic",
      health_excess_ms: excess,
    },
  }
  expect((await send(failed)).status).toBe(200)
  expect(await (await send()).json()).toMatchObject({
    data: [{ next: "retry_or_use_alternative" }],
  })
  const delivered = {
    ...record,
    expected_revision: 2,
    reason: "delivery",
    employee_notice: {
      at: now,
      evidence_id: crypto.randomUUID(),
      outcome: "delivered",
      channel: "paper",
      health_excess_ms: excess,
    },
  }
  expect(
    (
      await send({
        ...delivered,
        employee_notice: { ...delivered.employee_notice, health_excess_ms: 1 },
      })
    ).status,
  ).toBe(409)
  expect((await send(delivered)).status).toBe(200)
  expect((await send(delivered)).status).toBe(409)
  const medical = {
    ...delivered,
    expected_revision: 3,
    physician_provision: { at: now, evidence_id: crypto.randomUUID() },
  }
  expect((await send(medical)).status).toBe(200)
  await seed(0, shifts[0]!.id, 2, "void").run()
  expect((await send(record, key)).status).toBe(200)
  expect(
    (await send({ ...medical, expected_revision: 4, reason: "correction", employee_notice: null }))
      .status,
  ).toBe(409)
  expect(
    (await send({ ...medical, expected_revision: 4, status: "voided", reason: "cancelled" }))
      .status,
  ).toBe(200)
  const page = await send(undefined, undefined, path + "?id=" + record.id + "&history=true")
  expect(await page.json()).toMatchObject({
    data: [
      { revision: 5, status: "voided" },
      { revision: 4, physician_provision: medical.physician_provision },
      { revision: 3, employee_notice: delivered.employee_notice },
      { revision: 2, employee_notice: failed.employee_notice },
      {
        revision: 1,
        calculation: {
          worked_ms: 264 * 3600000,
          health_over_80h: true,
          calendar_days: 31,
          person_revision: expect.any(Number),
        },
        shifts,
      },
    ],
  })
})
