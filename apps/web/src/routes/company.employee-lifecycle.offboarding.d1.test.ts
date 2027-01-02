import { expect, test } from "vitest"
import { endEmployment } from "@tests/company/end-employment.test-support"
import { employedApiFixture } from "@tests/employed-api"

const permissions = ["employee:read", "iam:read", "application:read:all"]
const path = "company/employee-lifecycle/offboarding?employee_id="

test("退職後も貸与中の備品と割当、アカウント、開始前の代理を点検できる。回収した版は残さない", async () => {
  const { fixture, call, db, person, grant } = await employedApiFixture(
    "/",
    "equipment,booking,license",
    [...permissions, "equipment:read", "equipment:write", "license:read", "license:write"],
  )
  const holder = fixture.people[2]!
  const employee = holder.employeeId
  const check = async () => {
    const response = await call(path + employee)
    expect(response.status, await response.clone().text()).toBe(200)
    return response.json()
  }
  const item = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    tag: "A-1",
    kind: "equipment",
    action: "register",
    name: "Display",
    location: null,
    holder_id: null,
    due_on: null,
    reason: "New",
  }
  expect((await call("asset/equipment", item)).status).toBe(200)
  expect(
    (
      await call("asset/equipment", {
        ...item,
        expected_revision: 1,
        action: "lend",
        holder_id: employee,
        due_on: "2099-01-01",
      })
    ).status,
  ).toBe(200)
  const license = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Editor",
    unit: "Seat",
    seats: 1,
    renews_on: "2027-04-01",
    owner_id: person.employeeId,
    contract: null,
    action: "register",
    reason: "Subscribed",
  }
  expect((await call("asset/licenses", license)).status).toBe(200)
  const assignment = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    license_id: license.id,
    employee_id: employee,
    assigned_on: "2020-01-01",
    revoked_on: null,
    reason: "Joined",
  }
  expect((await call("asset/licenses/assignments", assignment)).status).toBe(200)
  const now = fixture.at.getTime()
  const delegate = (from: string, to: string, start: number, end: number, revoked: number | null) =>
    db
      .prepare(
        "INSERT INTO system_delegations(id,delegator_account_id,delegate_account_id,starts_at,ends_at,created_at,revoked_at) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(crypto.randomUUID(), from, to, now + start, now + end, now - 4000, revoked)
  await db.batch([
    delegate(holder.accountId, person.accountId, 1000, 2000, null),
    delegate(person.accountId, holder.accountId, -2000, 0, null),
    delegate(person.accountId, holder.accountId, -1000, 2000, now - 500),
  ])
  expect(await check()).toMatchObject({
    employment: "active",
    accounts: { linked: 1, known: 1, open: 1 },
    delegations: { given: 1, received: 0 },
  })
  await endEmployment(db, employee)
  expect(
    (await call(path + employee, undefined, undefined, undefined, undefined, holder)).status,
  ).toBe(401)
  expect(await check()).toMatchObject({
    employment: "retired",
    recovery: "pending",
    equipment: [{ id: item.id, revision: 2 }],
    license_assignments: [{ id: assignment.id, revision: 1 }],
  })
  expect(
    (await call("asset/equipment", { ...item, expected_revision: 2, action: "return" })).status,
  ).toBe(200)
  expect(
    (
      await call("asset/licenses/assignments", {
        ...assignment,
        expected_revision: 1,
        revoked_on: "2020-02-01",
        reason: "Returned",
      })
    ).status,
  ).toBe(200)
  expect(await check()).toMatchObject({
    recovery: "pending",
    equipment: [],
    license_assignments: [],
  })
  await db.batch([
    db
      .prepare(
        "UPDATE system_accounts SET status='suspended', token_version=token_version+1,updated_at=? WHERE id=?",
      )
      .bind(now + 1, holder.accountId),
    db
      .prepare("UPDATE system_delegations SET revoked_at=? WHERE delegator_account_id=?")
      .bind(now, holder.accountId),
  ])
  const suspended = await check()
  expect(suspended).toMatchObject({ recovery: "pending", roles: { direct: expect.any(Number) } })
  await db
    .prepare(
      "UPDATE system_role_bindings SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL",
    )
    .bind(now, holder.accountId)
    .run()
  expect(await check()).toMatchObject({
    recovery: "clear",
    accounts: { open: 0 },
    delegations: { given: 0, received: 0 },
  })
  const cleared = (await check()) as {
    recovery_target: { employment_id: string; employment_revision: number; ends_on: string }
    as_of: string
  }
  expect(cleared).toMatchObject({
    offboarding_complete: false,
    manual_review: null,
    recovery_revision: 0,
  })
  const done = { status: "done", completed_on: cleared.as_of, reference: "Receipt 1" }
  const pending = { status: "pending", completed_on: null, reference: null }
  const record = {
    employee_id: employee,
    target: cleared.recovery_target,
    expected_revision: 0,
    owner_employee_id: person.employeeId,
    checks: { external_access: pending, property: done, handover: done, other: done },
    reason: "Property returned",
  }
  const write = "company/employee-lifecycle/offboarding"
  expect((await call(write, record)).status).toBe(403)
  await grant("employee:lifecycle:apply").run()
  expect((await call(write, { ...record, owner_employee_id: employee })).status).toBe(409)
  expect(
    (
      await call(write, {
        ...record,
        checks: { ...record.checks, external_access: { ...done, completed_on: "2099-01-01" } },
      })
    ).status,
  ).toBe(409)
  const saved = await call(write, record)
  expect(saved.status, await saved.clone().text()).toBe(200)
  expect(await check()).toMatchObject({
    recovery: "clear",
    offboarding_complete: false,
    recovery_revision: 1,
  })
  const closed = {
    ...record,
    expected_revision: 1,
    checks: { ...record.checks, external_access: done },
    owner_employee_id: fixture.people[1]!.employeeId,
    reason: "Service stopped",
  }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect((await call(write, closed, key)).status).toBe(200)
  }
  expect((await call(write, closed)).status).toBe(409)
  expect(await check()).toMatchObject({
    offboarding_complete: true,
    recovery_revision: 2,
    recovery_history: [
      { revision: 2, owner_employee_id: closed.owner_employee_id },
      { revision: 1, owner_employee_id: person.employeeId },
    ],
  })
  const withoutAssets = await call(path + employee, undefined, undefined, "none")
  expect(await withoutAssets.json()).toMatchObject({
    offboarding_complete: false,
    recovery: "unchecked",
    equipment: null,
    license_assignments: null,
  })
  // 雇用が再び有効になり、もう一度終了しても前回の確認では完了しない。
  await endEmployment(db, employee, "2099-01-01")
  expect(await check()).toMatchObject({
    employment: "active",
    offboarding_complete: false,
    manual_review: null,
  })
  await endEmployment(db, employee)
  expect(await check()).toMatchObject({
    employment: "retired",
    offboarding_complete: false,
    manual_review: null,
    recovery_revision: 2,
  })
  expect((await call(write, { ...closed, expected_revision: 2 })).status).toBe(409)
  expect((await call(write, closed, key)).status).toBe(200)
})

test("有効な台帳の参照権限や人事・承認・権限管理のいずれかを欠けば、対象の有無も返さない", async () => {
  const { call, fixture } = await employedApiFixture("/", "equipment", permissions)
  const employee = fixture.people[2]!
  expect((await call(path + employee.employeeId)).status).toBe(403)
  expect((await call(path + crypto.randomUUID())).status).toBe(403)
  expect(
    (await call(path + employee.employeeId, undefined, undefined, "none", undefined, employee))
      .status,
  ).toBe(403)
  expect((await call(path + crypto.randomUUID(), undefined, undefined, "none")).status).toBe(404)
  expect((await call(path + "%20")).status).toBe(400)
})
