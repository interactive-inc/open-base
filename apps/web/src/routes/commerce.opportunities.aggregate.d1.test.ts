import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"
import { grantPermissions } from "@tests/grant-permissions"

const root = "commerce/opportunities"
const conditions = { from: "2027-01-01", to: "2027-01-31", group_by: "month" }

test("最新の商談だけを数え、集計条件の版を本人だけが再実行する", async () => {
  const { db, call, fixture, person } = await employedApiFixture("/", "opportunity", [
    "opportunity:read",
    "opportunity:write",
    "opportunity:stage",
  ])
  const stage = await registerOpportunityStage(call)
  const deal = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: null,
    stage_id: stage.id,
    close_on: conditions.from,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
    expected_revision: 0,
    amount_yen: 10,
  }
  const other = { ...deal, id: crypto.randomUUID() }
  for (const value of [
    deal,
    { ...deal, expected_revision: 1, amount_yen: 25 },
    other,
    { ...other, expected_revision: 1, status: "cancelled" },
    { ...deal, id: crypto.randomUUID(), amount_yen: null, close_on: conditions.to },
    { ...deal, id: crypto.randomUUID(), close_on: "2027-02-01" },
  ]) {
    const response = await call(root, value)
    expect(response.status, await response.clone().text()).toBe(200)
  }
  const range = `from=${conditions.from}&to=${conditions.to}`
  expect(await (await call(`${root}?${range}`)).json()).toMatchObject({
    data: [expect.anything(), expect.anything()],
  })
  const aggregate = `${root}/aggregate?${range}&group_by=`
  const totals = { count: 2, amount_yen: 25, unpriced_count: 1 }
  for (const [group, key] of Object.entries({
    month: "2027-01",
    department: null,
    employee: null,
    stage: stage.id,
  })) {
    expect(await (await call(aggregate + group)).json()).toMatchObject({
      data: [{ ...totals, key }],
    })
  }
  expect(await (await call(aggregate + "month&outcome=won")).json()).toMatchObject({ data: [] })
  expect((await call(aggregate + "amount_yen")).status).toBe(400)
  expect(
    (await call(root + "/aggregate?group_by=month&from=2027-01-01&to=2029-02-01")).status,
  ).toBe(400)
  const reports = root + "/reports"
  const report = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Monthly review",
    conditions,
    dashboard: "Review",
    position: 3,
  }
  const key = crypto.randomUUID()
  expect(await (await call(reports, report, key)).json()).toMatchObject({ revision: 1 })
  expect(await (await call(reports, report, key)).json()).toMatchObject({ revision: 1 })
  const next = { ...report, expected_revision: 1, conditions: { ...conditions, group_by: "stage" } }
  expect((await call(reports, next)).status).toBe(200)
  expect((await call(reports, next)).status).toBe(409)
  const board = root + "/dashboard?dashboard=Review"
  expect(await (await call(board)).json()).toMatchObject({
    data: [{ report: { revision: 2 }, groups: [{ key: stage.id, ...totals }] }],
  })
  expect(
    await (await call(root + "/dashboard?id=" + report.id + "&revision=1")).json(),
  ).toMatchObject({ data: [{ report: { revision: 1 }, groups: [{ key: "2027-01", ...totals }] }] })
  const reader = fixture.people.find((p) => p.accountId !== person.accountId)!
  const read = (path: string, body?: unknown) =>
    call(path, body, undefined, undefined, undefined, reader)
  expect((await read(aggregate + "stage")).status).toBe(403)
  expect((await read(board)).status).toBe(403)
  await grantPermissions(db, reader.accountId, ["opportunity:read"])
  expect(await (await read(board)).json()).toMatchObject({ data: [] })
  expect((await read(reports, { ...report, expected_revision: 2 })).status).toBe(409)
  expect((await call(reports, { ...report, expected_revision: 2, archived: true })).status).toBe(
    200,
  )
  expect(await (await call(board)).json()).toMatchObject({ data: [] })
})
