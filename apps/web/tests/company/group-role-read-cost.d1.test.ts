import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { SystemActorRoleGuardAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-actor-role-guard.adapter"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-authorization.adapter"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { CheckActorAccountCoverage } from "@open-base/core/system/authorization/interface/queries/check-actor-account-coverage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { AuthorizeSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import type { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { SystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/system-account-provisioning"
import { AuthorizeMachineOperation } from "@open-base/core/system/authorization/interface/queries/authorize-machine-operation"
import { AuthorizeCredentialIssuance } from "@open-base/core/system/identity/interface/queries/authorize-credential-issuance"
import { SystemActorPrincipalGuardAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-actor-principal-guard.adapter"
import { createGroupRoleFixture } from "@tests/company/group-role.test-support"
import { expect, test } from "vitest"

const now = new Date("2026-06-01T00:00:00.000Z")

test("一人の権限を読む行の数は、ほかの人の割り当ての数と会社の人数で増えない", async () => {
  const fixture = await createGroupRoleFixture()
  const context = createContext(fixture.database, () => now)
  const person = await fixture.account()
  const target = await fixture.account()
  const top = await fixture.unit()
  const unit = await fixture.unit(top)
  const team = await fixture.unit(null, "chosen")
  const roleId = await fixture.role(["iam:write", "records:write"])
  await fixture.employ(person.id, [unit])
  await fixture.employ(target.id, [unit])
  await fixture.join(person.id, team)
  const agent = await fixture.account("agent")
  await fixture.join(agent.id, team)
  await fixture.bind(person.id, roleId)
  await fixture.bindGroup(top, await fixture.role(["records:read"]))
  await fixture.bindGroup(team, await fixture.role(["records:export"]))

  const read = await new AuthorizeSystemRead(context).execute({
    authentication: {
      accountId: person.id,
      tokenVersion: 0,
      issuedAtMs: 200,
      expiresAtMs: Date.now() + 86_400_000,
      machineCredentialId: null,
      identityBindingId: null,
      sessionFamilyId: null,
    },
    at: now,
  })
  const operation = await new AuthorizeHumanOperation(context).execute({
    accountId: person.id,
    tokenVersion: 0,
    sessionFamilyId: null,
    permissions: ["records:export"],
    now,
  })
  if (read === null || read instanceof Error) {
    throw new Error("read authorization is unavailable", { cause: read })
  }
  if (operation === "forbidden" || operation instanceof Error) {
    throw new Error("operation authorization is unavailable", { cause: operation })
  }
  const readAssertions = read.assertions(now)
  if (readAssertions instanceof Error) {
    throw readAssertions
  }

  const machine = await new AuthorizeMachineOperation(context).prepare({
    actor: {
      accountId: agent.id,
      tokenVersion: 0,
      credentialId: await fixture.credential(agent.principalId, now),
      issuedAtMs: 200,
    },
    resource: null,
    permissions: ["records:export"],
    now,
  })
  if (machine === "forbidden" || machine instanceof Error) {
    throw new Error("machine authorization is unavailable", { cause: machine })
  }
  const disclosure = await new AuthorizeSystemAuditDisclosure(context).prepare({
    accountId: person.id,
    tokenVersion: 0,
    sessionFamilyId: null,
    permission: "records:export",
    purpose: null,
    now,
  })
  if (disclosure instanceof Error) {
    throw disclosure
  }
  const provisioned = new SystemAccountProvisioning(context).prepare({
    actorAccountId: person.id,
    email: "you@example.com",
    roleId: roleId as IamRoleIdValue["value"],
    provider: "passkey",
    now,
  })
  if (provisioned instanceof Error) {
    throw provisioned
  }

  const statements = {
    authorization: new SystemD1AuthorizationAdapter(context).statementForAccount(person.id),
    read: readAssertions[0]!,
    human: operation.assertions[0]!,
    roleGuard: new SystemActorRoleGuardAdapter(context).prepare({
      actorAccountId: person.id,
      storedRoleId: roleId,
    }),
    coverage: new CheckActorAccountCoverage(context).prepare(person.id, target.id),
    principal: new SystemActorPrincipalGuardAdapter(context).prepare(person.id, target.principalId),
    issuance: toD1Statement(
      fixture.database,
      new AuthorizeCredentialIssuance(context).prepare({
        actorAccountId: person.id,
        accountId: target.id,
        now,
        allowSelf: false,
      }),
    ),
    machine: machine[0]!,
    disclosure: disclosure.assertions[0]!,
    provisioning: provisioned.identityStatements[1]!,
  }
  const measure = async () => {
    const results = await fixture.database.batch(Object.values(statements))
    return Object.fromEntries(
      Object.keys(statements).map((name, index) => [name, results[index]!.meta.rows_read]),
    )
  }
  const before = await measure()
  expect(Math.max(...Object.values(before))).toBeLessThan(200)

  // ほかの2000人を、同じ部署と同じチームに入れ、それぞれに本人への割り当ても付ける。
  const people = 2000
  const each = `WITH RECURSIVE sequence (n) AS (
    SELECT 1 UNION ALL SELECT n + 1 FROM sequence WHERE n < ${people}
  )`
  const accountId = "printf('%08x-0000-4000-8000-000000000000', n)"
  await fixture.database.batch([
    fixture.database.prepare(
      `${each} INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       SELECT ${accountId}, 'active', 0, 100, 100 FROM sequence`,
    ),
    fixture.database
      .prepare(
        `${each} INSERT INTO system_role_bindings (id, account_id, role_id, created_at)
         SELECT printf('%08x-0000-4000-9000-000000000000', n), ${accountId}, ?, 100 FROM sequence`,
      )
      .bind(roleId),
    fixture.database.prepare(
      `${each} INSERT INTO company_employees (id, name, created_at, updated_at, account_id, status)
       SELECT 'other-' || n, 'Example', 100, 100, ${accountId}, 'active' FROM sequence`,
    ),
    fixture.database
      .prepare(
        `${each} INSERT INTO company_assignments (employee_id, unit_id, type)
         SELECT 'other-' || n, ?, 'primary' FROM sequence`,
      )
      .bind(unit),
    fixture.database
      .prepare(
        `${each} INSERT INTO company_unit_members (unit_id, account_id, role, added_at, added_by_account_id)
         SELECT ?, ${accountId}, 'member', '2026-01-01T00:00:00.000Z', ${accountId} FROM sequence`,
      )
      .bind(team),
    fixture.database
      .prepare(
        `${each} INSERT INTO company_units (id, code, name, kind, parent_id)
         SELECT 'unit-' || n, 'unit-' || n, 'Example', 'TEAM', ? FROM sequence`,
      )
      .bind(top),
    fixture.database
      .prepare(
        `${each} INSERT INTO system_group_role_bindings (id, group_id, role_id, created_at)
         SELECT printf('%08x-0000-4000-a000-000000000000', n), 'unit-' || n, ?, 100 FROM sequence`,
      )
      .bind(roleId),
  ])
  const after = await measure()
  // 索引の範囲の終わりを確かめる1行ずつの差だけを許す。
  for (const [name, rows] of Object.entries(before)) {
    expect(after[name], name).toBeLessThanOrEqual(rows + 10)
  }

  const other = new AccountIdValue({ value: "00000001-0000-4000-8000-000000000000" }).value
  const resolved = await new SystemD1AuthorizationAdapter(context).resolveForAccount({
    accountId: other,
    resource: null,
    at: now,
  })
  if (resolved === null || resolved instanceof Error) {
    throw new Error("authorization is unavailable", { cause: resolved })
  }
  expect([...resolved.permissionKeys].sort()).toEqual([
    "iam:write",
    "records:export",
    "records:read",
    "records:write",
  ])
})

test("DBが統計を取った後も、一人の権限を読む行の数は、部署の数で増えない", async () => {
  const fixture = await createGroupRoleFixture()
  const person = await fixture.account()
  const top = await fixture.unit()
  await fixture.employ(person.id, [await fixture.unit(top)])
  await fixture.bindGroup(top, await fixture.role(["records:read"]))
  const statement = new SystemD1AuthorizationAdapter(
    createContext(fixture.database, () => now),
  ).statementForAccount(person.id)
  const before = await statement.all()
  expect(before.results).toHaveLength(1)

  // 部署が少ないほど、全て読む方が速いと見積もられやすい。
  for (let count = 0; count < 40; count += 1) {
    await fixture.unit(top)
  }
  await fixture.run("ANALYZE")
  const after = await statement.all()
  expect(after.results).toEqual(before.results)
  expect(after.meta.rows_read).toBeLessThanOrEqual(before.meta.rows_read + 10)
})
