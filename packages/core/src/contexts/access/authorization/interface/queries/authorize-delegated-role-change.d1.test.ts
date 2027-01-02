import { createContext } from "@open-base/core/lib/database/create-context"
import { ForbiddenError } from "@open-base/core/lib/errors"
import { AuthorizationRecheckFailureValue } from "@open-base/core/access/authorization/domain/values/authorization-recheck-failure.value"
import { AuthorizeDelegatedRoleChange } from "@open-base/core/access/authorization/interface/queries/authorize-delegated-role-change"
import { createGroupRoleFixture } from "@tests/company/group-role.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { expect, test } from "vitest"

const now = new Date("2035-01-01T00:00:00Z")

async function fixture() {
  const f = await createGroupRoleFixture()
  const manager = await f.account()
  const member = await f.account()
  const parent = await f.unit()
  const child = await f.unit(parent)
  const team = await f.unit(parent, "chosen")
  const roleId = await f.role(["records:read"])
  const managerRoleId = await f.role(["access:assign", "records:read"])
  await f.bind(manager.id, managerRoleId)
  await f.employ(member.id, [child])
  await f.run("CREATE TABLE test_mandates(id TEXT PRIMARY KEY, revision INTEGER)")
  await f.run("CREATE TABLE test_changes(id TEXT PRIMARY KEY)")
  await f.run("CREATE TABLE test_audits(id TEXT PRIMARY KEY)")
  await f.run("INSERT INTO test_mandates VALUES ('assignment-1', 1)")
  const check = new AuthorizeDelegatedRoleChange(createContext(f.database, () => now))
  const props: Parameters<AuthorizeDelegatedRoleChange["execute"]>[0] = {
    authentication: {
      accountId: manager.id,
      tokenVersion: 0,
      issuedAtMs: now.getTime(),
      expiresAtMs: now.getTime() + 120_000,
      machineCredentialId: null,
      identityBindingId: null,
      sessionFamilyId: null,
    },
    stepUpToken: await seedSystemStepUpGrant(f, manager.id, now),
    managementPermission: "access:assign",
    managedGroupIds: [parent],
    targetAccountId: member.id,
    role: { id: roleId, sensitive: false, privileged: false },
    delegation: {
      id: "assignment-1",
      managerAccountId: manager.id,
      groupId: parent,
      roleId,
      permissionKeys: ["records:read"],
      startsAt: now,
      endsAt: new Date(now.getTime() + 60_000),
      revokedAt: null,
    },
    change: { kind: "grant" },
    authorityAssertions: [
      f.database.prepare(`SELECT CASE WHEN EXISTS (
        SELECT 1 FROM test_mandates WHERE id = 'assignment-1' AND revision = 1
      ) THEN 1 ELSE json_extract('{}','test_mandate_changed') END`),
    ],
  }
  return { f, check, props, manager, member, team, managerRoleId }
}

test("管理を委任された本人が配下の人に許可されたロールを付け外しする。全体の変更権限は要らない", async () => {
  const { f, check, props, manager } = await fixture()
  const binding = {
    delegationId: props.delegation.id,
    accountId: props.targetAccountId,
    groupId: props.delegation.groupId,
    roleId: props.role.id,
  }
  for (const change of [props.change, { kind: "revoke", binding }] as const) {
    const proof = await check.execute({ ...props, change })
    if (proof instanceof Error) {
      throw proof
    }
    expect(proof.principalId).toBe(manager.principalId)
    await f.database.batch([
      ...proof.assertions,
      change.kind === "grant"
        ? f.database.prepare("INSERT INTO test_changes VALUES (?)").bind(binding.delegationId)
        : f.database.prepare("DELETE FROM test_changes WHERE id = ?").bind(binding.delegationId),
      f.database.prepare("INSERT INTO test_audits VALUES (?)").bind(change.kind),
    ])
    expect(await f.database.prepare("SELECT count(*) FROM test_changes").first("count(*)")).toBe(
      change.kind === "grant" ? 1 : 0,
    )
  }
  expect(await f.database.prepare("SELECT count(*) FROM test_audits").first("count(*)")).toBe(2)
  expect(
    await check.execute({
      ...props,
      change: { kind: "revoke", binding: { ...binding, delegationId: "unrelated" } },
    }),
  ).toBeInstanceOf(ForbiddenError)
})

test("配下のチームへの参加だけでは親の所属にならず、機械にも付けられない", async () => {
  const { f, check, props, team } = await fixture()
  const other = await f.account()
  await f.join(other.id, team)
  expect(await check.execute({ ...props, targetAccountId: other.id })).toBeInstanceOf(
    ForbiddenError,
  )
  const agent = await f.account("agent")
  await f.employ(agent.id, [props.delegation.groupId])
  expect(await check.execute({ ...props, targetAccountId: agent.id })).toBeInstanceOf(
    ForbiddenError,
  )
})

test("本人への直接の管理権限、配る権限、再認証、委任の照合がすべて要る", async () => {
  const { f, check, props, manager, managerRoleId } = await fixture()
  for (const update of [
    { authorityAssertions: [] },
    { managedGroupIds: [] },
    { managementPermission: "records:read" },
    { role: { ...props.role, sensitive: true } },
    { stepUpToken: "b".repeat(64) },
    { authentication: { ...props.authentication, tokenVersion: 1 } },
    { authentication: { ...props.authentication, machineCredentialId: "agent" } },
    { delegation: { ...props.delegation, endsAt: now } },
  ]) {
    expect(await check.execute({ ...props, ...update })).toBeInstanceOf(ForbiddenError)
  }
  await f.run(
    "DELETE FROM system_iam_role_permissions WHERE role_id = ? AND permission_key = 'records:read'",
    managerRoleId,
  )
  expect(await check.execute(props)).toBeInstanceOf(ForbiddenError)
  await f.give("team", manager.id, await f.role(["records:read", "access:assign"]))
  expect(await check.execute(props)).not.toBeInstanceOf(Error)
  await f.run(
    "UPDATE system_role_bindings SET revoked_at = ? WHERE role_id = ?",
    now.getTime(),
    managerRoleId,
  )
  expect(await check.execute(props)).toBeInstanceOf(ForbiddenError)
})

test.each([
  "異動",
  "退職",
  "停止",
  "ロール変更",
  "本人の再認証失効",
  "管理者の資格失効",
  "委任取消",
])("照合後に%sがあれば監査と書き込みを含むバッチ全体を止める", async (change) => {
  const { f, check, props, member, manager } = await fixture()
  const proof = await check.execute(props)
  if (proof instanceof Error) {
    throw proof
  }
  if (change === "異動") {
    await f.run("DELETE FROM company_assignments")
  } else if (change === "退職") {
    await f.run("UPDATE company_employees SET status = 'retired'")
  } else if (change === "停止") {
    await f.run(
      "UPDATE system_accounts SET status = 'suspended', token_version = 1, updated_at = 101 WHERE id = ?",
      member.id,
    )
  } else if (change === "ロール変更") {
    await f.run(
      "INSERT INTO system_iam_role_permissions(role_id, permission_key) VALUES (?, 'records:edit')",
      props.role.id,
    )
  } else if (change === "本人の再認証失効") {
    await f.run("UPDATE system_step_up_grants SET revoked_at = ?", now.getTime())
  } else if (change === "管理者の資格失効") {
    await f.run("UPDATE system_accounts SET token_version = 1 WHERE id = ?", manager.id)
  } else {
    await f.run("UPDATE test_mandates SET revision = 2")
  }
  const cause = await f.database
    .batch([
      f.database.prepare("INSERT INTO test_changes VALUES ('test')"),
      f.database.prepare("INSERT INTO test_audits VALUES ('test')"),
      ...proof.assertions,
    ])
    .then(
      () => null,
      (error: unknown) => error,
    )
  expect(cause).toBeInstanceOf(Error)
  if (change === "委任取消") {
    // 古い許可を再送されても、割当本体も監査も残さない。
    await expect(
      f.database.batch([
        f.database
          .prepare(
            "INSERT INTO system_role_bindings (id, account_id, role_id, created_at) VALUES (?, ?, ?, ?)",
          )
          .bind(crypto.randomUUID(), member.id, props.role.id, now.getTime()),
        ...proof.assertions,
      ]),
    ).rejects.toThrow()
    expect(
      await f.database
        .prepare(
          "SELECT count(*) AS total FROM system_role_bindings WHERE account_id=? AND role_id=?",
        )
        .bind(member.id, props.role.id)
        .first("total"),
    ).toBe(0)
    expect(
      await check.execute({ ...props, delegation: { ...props.delegation, revokedAt: now } }),
    ).toBeInstanceOf(ForbiddenError)
  } else {
    const rejection = new AuthorizationRecheckFailureValue({ cause })
    expect(rejection.rejects(change === "管理者の資格失効" ? "read" : "delegated")).toBe(true)
    expect(await check.execute(props)).toBeInstanceOf(ForbiddenError)
  }
  expect(await f.database.prepare("SELECT count(*) FROM test_changes").first("count(*)")).toBe(0)
  expect(await f.database.prepare("SELECT count(*) FROM test_audits").first("count(*)")).toBe(0)
})
