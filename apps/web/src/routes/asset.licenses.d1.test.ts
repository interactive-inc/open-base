import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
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

test("同じ割当の二重送信は、確かめる直前に先の要求が確定しても、同じ版を返す", async () => {
  const { fixture, call } = await setup()
  const [owner, holder] = fixture.people.map((person) => person.employeeId)
  const license = subscription(owner!)
  expect((await call(licenses, license)).status).toBe(200)
  const body = seat(license.id, holder!)
  const key = crypto.randomUUID()
  const real = fixture.context.env.DB
  let first: Response | null = null
  let reading = false
  // 後の要求が割当の一覧を読む直前に、先の要求を最後まで終わらせる。
  fixture.context.env.DB = new Proxy(real, {
    get(target, property) {
      if (property === "prepare") {
        return (query: string) => {
          reading ||= query.includes("count(*) AS assigned")
          return target.prepare(query)
        }
      }
      if (property === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          if (reading && first === null) {
            first = await call(assignments, body, key)
          }
          return target.batch(statements)
        }
      }
      return Reflect.get(target, property)
    },
  })
  const pending = call(assignments, body, key)
  fixture.context.env.DB = real
  const second = await pending
  expect(await second.json()).toEqual({ id: body.id, revision: 1 })
  expect(first).toMatchObject({ status: 200 })
})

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

  const revoke = {
    ...assigned,
    expected_revision: 1,
    revoked_on: "2020-02-01",
    reason: "Left",
    revocation_reference: "Confirmation 1",
  }
  expect((await call(assignments, { ...assigned, revocation_reference: "Premature" })).status).toBe(
    400,
  )
  expect((await call(assignments, { ...assigned, employee_id: "bad id" })).status).toBe(400)
  expect((await call(assignments, { ...revoke, employee_id: second })).status).toBe(409)
  expect((await call(assignments, { ...revoke, revoked_on: "2019-12-31" })).status).toBe(400)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect((await call(assignments, revoke, key)).status).toBe(200)
  }
  expect((await call(assignments, { ...revoke, reason: "Other" }, key)).status).toBe(409)
  expect((await call(assignments, { ...revoke, expected_revision: 2 })).status).toBe(400)

  expect((await call(assignments, seat(license.id, second!))).status).toBe(200)
  expect(await (await call(`${assignments}?id=${assigned.id}`)).json()).toMatchObject({
    data: [{ holder_employment: null }],
  })
  const history = (await (await call(`${assignments}?id=${assigned.id}&history=true`)).json()) as {
    data: Assigned[]
  }
  expect(history.data).toMatchObject([
    {
      revision: 2,
      revoked_on: "2020-02-01",
      revoked_by: person.employeeId,
      revocation_reference: "Confirmation 1",
    },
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

  expect(await (await call(`${licenses}?review_on=2000-01-01`)).json()).toMatchObject({
    data: [{ id: license.id, owner_employment: "inactive", available_seats: 1 }],
  })
  expect(
    (await call(`${licenses}?id=${license.id}&history=true&review_on=2000-01-01`)).status,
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
    owner_employee_id: null,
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
  // 今日が契約の期間の外なら断る。
  const upcoming = { ...contract, id: crypto.randomUUID(), starts_on: "2999-01-01" }
  expect((await call("commerce/contracts", upcoming)).status).toBe(200)
  const early = await call(licenses, { ...license, contract: { ...reference, id: upcoming.id } })
  expect(early.status).toBe(409)
  expect(await early.text()).toContain("license_contract_unavailable")
  // 締結前の契約は断り、締結した後も、合意していない締結前の版は指せない。
  const draft = {
    ...contract,
    id: crypto.randomUUID(),
    concluded_on: null,
    status: "draft",
    change: { type: "drafted" },
  }
  expect((await call("commerce/contracts", draft)).status).toBe(200)
  const drafted = { ...license, id: crypto.randomUUID(), contract: { ...reference, id: draft.id } }
  const refused = await call(licenses, drafted)
  expect(refused.status).toBe(409)
  expect(await refused.text()).toContain("license_contract_unavailable")
  const signed = { ...contract, id: draft.id, expected_revision: 1 }
  expect((await call("commerce/contracts", signed)).status).toBe(200)
  expect((await call(licenses, drafted)).status).toBe(409)
  expect(
    (await call(licenses, { ...drafted, contract: { ...drafted.contract, revision: 2 } })).status,
  ).toBe(200)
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
  const unavailable = await call(licenses, other)
  expect(unavailable.status).toBe(409)
  expect(await unavailable.text()).toContain("license_contract_unavailable")
})

test("参照と変更の権限を分け、版の更新と、割当が指す契約の削除はデータベースが拒否する", async () => {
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
  ]) {
    await expect(db.prepare(statement).run()).rejects.toThrow()
  }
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

test("契約と割当は理由を省いて記録でき、割当を消すと席が空き、割当が残らなければ契約を読んだ版で消せる", async () => {
  const { db, call, fixture } = await setup()
  const remove = (path: string, revision: number) =>
    call(
      `${path}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
  const [owner, first, second] = fixture.people.map((person) => person.employeeId)
  const { reason: _licenseReason, ...license } = subscription(owner!)
  expect((await call(licenses, license)).status).toBe(200)
  const { reason: _seatReason, ...held } = seat(license.id, first!)
  expect((await call(assignments, held)).status).toBe(200)
  const { reason: _otherReason, ...waiting } = seat(license.id, second!)
  expect((await call(assignments, waiting)).status).toBe(409)
  expect(
    (await call(assignments, { ...held, expected_revision: 1, revoked_on: "2020-02-01" })).status,
  ).toBe(200)
  expect((await call(assignments, { ...waiting, id: crypto.randomUUID() })).status).toBe(200)

  // 回収した割当も契約を指すので、契約は消さない。
  const referenced = await remove(`${licenses}/${license.id}`, 1)
  expect(referenced.status).toBe(409)
  expect(await referenced.text()).toContain("license_referenced")
  expect(await countAuditEvents(db, "license.record.deleted", license.id)).toBe(0)

  const stale = await remove(`${assignments}/${held.id}`, 1)
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("license_assignment_revision_conflict")
  expect((await remove(`${assignments}/${held.id}`, 2)).status).toBe(200)
  expect((await remove(`${assignments}/${held.id}`, 2)).status).toBe(404)
  const rows: { data: Assigned[] } = await (
    await call(`${assignments}?license_id=${license.id}`)
  ).json()
  for (const row of rows.data) {
    expect((await remove(`${assignments}/${row.id}`, row.revision)).status).toBe(200)
  }
  // 割当を消すと席が空く。
  const { reason: _againReason, ...again } = seat(license.id, second!)
  expect((await call(assignments, again)).status).toBe(200)
  expect((await remove(`${assignments}/${again.id}`, 1)).status).toBe(200)

  const removed = await remove(`${licenses}/${license.id}`, 1)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: license.id, deleted_revisions: 1 })
  expect((await remove(`${licenses}/${license.id}`, 1)).status).toBe(404)
  expect(await countAuditEvents(db, "license.record.deleted", license.id)).toBe(0)
  expect(await countAuditEvents(db, "license_assignment.record.deleted", held.id)).toBe(0)
})

test("ソフトウェアの契約の変更権限が無い人は契約も割当も消せない", async () => {
  const { call } = await employedApiFixture("/", features, ["license:read"], 0)
  for (const path of [licenses, assignments]) {
    const response = await call(
      `${path}/${crypto.randomUUID()}?expected_revision=1`,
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
  }
})
