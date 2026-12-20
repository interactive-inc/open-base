import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

const licenses = "asset/licenses"
const assignments = "asset/licenses/assignments"
const features = "license,counterparty,organization,contract"

async function setup(permissions: string[] = []) {
  return employedApiFixture("/", features, ["license:read", "license:write", ...permissions], 0)
}

function subscription(owner: string) {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Editor",
    unit: "Business plan, per user",
    seats: 1,
    renews_on: "2027-04-01",
    owner_id: owner,
    contract: null as unknown,
    action: "register",
    reason: "Subscribed",
  }
}

function seat(license: string, employee: string) {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    license_id: license,
    employee_id: employee,
    assigned_on: "2020-01-01",
    revoked_on: null as string | null,
    reason: "Joined the team",
  }
}

type Listed = { id: string; revision: number; assigned: number; status: string }
type Assigned = {
  id: string
  revision: number
  revoked_on: string | null
  revoked_by: string | null
  assigned_by: string
  holder_employment: "active" | "inactive" | null
}

test("席数を超える割当と同じ従業員への重複を、同時の書込みでも拒否する", async () => {
  const { fixture, call } = await setup()
  const [owner, first, second, third] = fixture.people.map((person) => person.employeeId)
  const license = subscription(owner!)
  expect((await call(licenses, license, undefined, "counterparty")).status).toBe(404)
  expect((await call(licenses, { ...license, owner_id: crypto.randomUUID() })).status).toBe(409)
  expect((await call(licenses, license)).status).toBe(200)

  const racing = [seat(license.id, first!), seat(license.id, second!)]
  const raced = await Promise.all(racing.map((body) => call(assignments, body)))
  expect(raced.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  const holder = racing[raced.findIndex((response) => response.status === 200)]!

  const grow = { ...license, expected_revision: 1, action: "amend", seats: 3, reason: "More" }
  expect((await call(licenses, grow)).status).toBe(200)
  expect((await call(assignments, seat(license.id, holder.employee_id))).status).toBe(409)
  expect((await call(assignments, seat(license.id, crypto.randomUUID()))).status).toBe(409)
  expect(
    (await call(assignments, { ...seat(license.id, third!), assigned_on: "2999-01-01" })).status,
  ).toBe(409)
  const other = racing.find((body) => body !== holder)!
  expect((await call(assignments, { ...other, id: crypto.randomUUID() })).status).toBe(200)

  const shrink = { ...grow, expected_revision: 2, seats: 1, reason: "Fewer" }
  expect((await call(licenses, shrink)).status).toBe(409)
  const ending = { ...grow, expected_revision: 2, action: "end", reason: "Cancelled" }
  expect((await call(licenses, ending)).status).toBe(409)

  const listed = (await (await call(`${licenses}?id=${license.id}`)).json()) as { data: Listed[] }
  expect(listed.data).toMatchObject([{ id: license.id, revision: 2, assigned: 2, seats: 3 }])
  const versions = (await (await call(`${licenses}?id=${license.id}&history=true`)).json()) as {
    data: Listed[]
  }
  expect(versions.data.map((row) => [row.revision, row.assigned])).toEqual([
    [2, null],
    [1, null],
  ])
})

test("回収は割り当てた内容を変えずに日と担当者を残し、空いた席に割り当て直せる", async () => {
  const { fixture, call, person } = await setup()
  const [owner, first, second] = fixture.people.map((item) => item.employeeId)
  const license = subscription(owner!)
  expect((await call(licenses, license)).status).toBe(200)
  const assigned = seat(license.id, first!)
  expect((await call(assignments, assigned)).status).toBe(200)
  expect((await call(assignments, seat(license.id, second!))).status).toBe(409)

  const revoke = { ...assigned, expected_revision: 1, revoked_on: "2020-02-01", reason: "Left" }
  expect((await call(assignments, { ...revoke, employee_id: second })).status).toBe(409)
  expect((await call(assignments, { ...revoke, revoked_on: "2019-12-31" })).status).toBe(400)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) expect((await call(assignments, revoke, key)).status).toBe(200)
  expect((await call(assignments, { ...revoke, reason: "Other" }, key)).status).toBe(409)
  expect((await call(assignments, { ...revoke, expected_revision: 2 })).status).toBe(400)

  expect((await call(assignments, seat(license.id, second!))).status).toBe(200)
  const history = (await (await call(`${assignments}?id=${assigned.id}&history=true`)).json()) as {
    data: Assigned[]
  }
  expect(history.data).toMatchObject([
    { revision: 2, revoked_on: "2020-02-01", revoked_by: person.employeeId },
    { revision: 1, revoked_on: null, revoked_by: null, assigned_by: person.employeeId },
  ])
  const ending = { ...license, expected_revision: 1, action: "end", reason: "Cancelled" }
  expect((await call(licenses, ending)).status).toBe(409)
})

test("割当の一覧は指定の日に在籍していない従業員を示し、自動では回収しない", async () => {
  const { fixture, call } = await setup()
  const [owner, first] = fixture.people.map((item) => item.employeeId)
  const license = { ...subscription(owner!), seats: 2 }
  expect((await call(licenses, license)).status).toBe(200)
  const assigned = seat(license.id, first!)
  expect((await call(assignments, assigned)).status).toBe(200)

  const read = async (query: string) =>
    (await (await call(`${assignments}?${query}`)).json()) as { data: Assigned[]; as_of: string }
  const today = await read(`license_id=${license.id}&active=true`)
  expect(today.data).toMatchObject([{ id: assigned.id, holder_employment: "active" }])
  const before = await read(`license_id=${license.id}&active=true&as_of=2000-01-01`)
  expect(before).toMatchObject({
    as_of: "2000-01-01",
    data: [{ id: assigned.id, holder_employment: "inactive", revoked_on: null }],
  })
  expect((await read(`employee_id=${first}`)).data.map((row) => row.id)).toEqual([assigned.id])
  expect(
    (await call(`${assignments}?history=true&id=${assigned.id}&as_of=2000-01-01`)).status,
  ).toBe(400)

  const renewing = (await (await call(`${licenses}?renews_by=2027-04-30`)).json()) as {
    data: Listed[]
  }
  expect(renewing.data.map((row) => row.id)).toEqual([license.id])
  const later = (await (await call(`${licenses}?renews_by=2027-03-31`)).json()) as {
    data: Listed[]
  }
  expect(later.data).toEqual([])
})

test("契約の参照は契約の参照権限と、同じ取引先との有効な契約の版を確かめる", async () => {
  const { subjectOf, fixture, call } = await setup([
    "counterparty:read",
    "counterparty:write",
    "organization:read",
    "contract:read",
    "contract:write",
  ])
  const owner = fixture.people[0]!.employeeId
  const vendor = {
    id: crypto.randomUUID(),
    name: "Example Vendor",
    status: "active",
    relationships: [{ role: "supplier", starts_on: null, ends_on: null }],
    expected_revision: 0,
    reason: "Register",
  }
  expect((await call("external/counterparties", await subjectOf(vendor))).status).toBe(200)
  const contract = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Subscription agreement",
    reference: null,
    counterparty_id: vendor.id,
    counterparty_revision: 1,
    counterparty_name: vendor.name,
    counterparty_role: "supplier",
    kind: "license",
    consumer: false,
    formation: "electronic",
    concluded_on: "2020-01-01",
    starts_on: "2020-01-01",
    ends_on: null,
    renewal: { type: "none" },
    termination_notice_days: null,
    pricing: { method: "none" },
    pricing_note: null,
    obligations: [],
    terms: "Terms of service",
    documents: [],
    status: "active",
    termination: null,
    change: { type: "concluded" },
    reason: "Signed",
  }
  expect((await call("commerce/contracts", contract)).status).toBe(200)
  const reference = { id: contract.id, revision: 1, counterparty_id: vendor.id }
  const license = { ...subscription(owner), contract: reference }
  expect(
    (await call(licenses, license, undefined, "license,counterparty,organization")).status,
  ).toBe(403)
  expect(
    (await call(licenses, { ...license, contract: { ...reference, revision: 2 } })).status,
  ).toBe(409)
  expect(
    (
      await call(licenses, {
        ...license,
        contract: { ...reference, counterparty_id: crypto.randomUUID() },
      })
    ).status,
  ).toBe(409)
  expect((await call(licenses, license)).status).toBe(200)

  const terminated = {
    ...contract,
    expected_revision: 1,
    status: "terminated",
    termination: { notified_on: "2020-02-01", terminated_on: "2020-03-01", initiated_by: "mutual" },
    change: { type: "terminated" },
    reason: "Ended",
  }
  expect((await call("commerce/contracts", terminated)).status).toBe(200)
  const amend = { ...license, expected_revision: 1, action: "amend", seats: 2, reason: "More" }
  expect((await call(licenses, amend)).status).toBe(200)
  const other = { ...license, id: crypto.randomUUID() }
  expect((await call(licenses, other)).status).toBe(409)
})

test("参照と変更の権限を分け、版の更新と削除はデータベースが拒否する", async () => {
  const reader = await employedApiFixture("/", features, ["license:read"], 0)
  const owner = reader.fixture.people[0]!.employeeId
  expect((await reader.call(licenses)).status).toBe(200)
  expect((await reader.call(licenses, subscription(owner))).status).toBe(403)
  const nobody = await employedApiFixture("/", features, ["license:write"], 0)
  expect((await nobody.call(licenses, subscription(owner))).status).toBe(403)

  const { db, call, fixture } = await setup()
  const holder = fixture.people[0]!.employeeId
  const license = subscription(holder)
  expect((await call(licenses, license)).status).toBe(200)
  const assigned = seat(license.id, holder)
  expect((await call(assignments, assigned)).status).toBe(200)
  for (const statement of [
    "UPDATE license_revisions SET recorded_at = 'x'",
    "DELETE FROM license_revisions",
    "UPDATE license_assignment_revisions SET recorded_at = 'x'",
    "DELETE FROM license_assignment_revisions",
  ])
    await expect(db.prepare(statement).run()).rejects.toThrow()
  const row = await db
    .prepare("SELECT actor_account_id, snapshot_json FROM license_assignment_revisions LIMIT 1")
    .first<{ actor_account_id: string; snapshot_json: string }>()
  const snapshot = JSON.parse(row!.snapshot_json) as Record<string, unknown>
  const insert = (id: string, value: Record<string, unknown>) =>
    db
      .prepare(
        `INSERT INTO license_assignment_revisions
        (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
        VALUES (?, 1, ?, 'test', ?, 'now', ?)`,
      )
      .bind(id, row!.actor_account_id, crypto.randomUUID(), JSON.stringify(value))
      .run()
  const id = crypto.randomUUID()
  await expect(insert(id, { ...snapshot, id, employee_id: crypto.randomUUID() })).rejects.toThrow(
    /license_seats_exhausted/,
  )
  const ended = { ...license, status: "ended", action: "end", expected_revision: 1 }
  await expect(
    db
      .prepare(
        `INSERT INTO license_revisions
        (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
        VALUES (?, 2, ?, 'test', ?, 'now', ?)`,
      )
      .bind(license.id, row!.actor_account_id, crypto.randomUUID(), JSON.stringify(ended))
      .run(),
  ).rejects.toThrow(/license_seats_below_assigned/)
})
