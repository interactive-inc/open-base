import { createContext } from "@open-base/core/lib/database/create-context"
import { ForbiddenError } from "@open-base/core/lib/errors"
import { AuthorizeSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import type { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { SystemActorRoleGuardAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-actor-role-guard.adapter"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-authorization.adapter"
import { SystemAccountCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-account-catalog.repository"
import { SystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/system-account-provisioning"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import { AuthorizeMachineOperation } from "@open-base/core/system/authorization/interface/queries/authorize-machine-operation"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { CheckActorAccountCoverage } from "@open-base/core/system/authorization/interface/queries/check-actor-account-coverage"
import { ListSystemPermissionHolderAccounts } from "@open-base/core/system/authorization/interface/queries/list-system-permission-holder-accounts"
import { IssuePasskeyEnrollment } from "@open-base/core/system/identity/application/issue-passkey-enrollment"
import { SystemActorPrincipalGuardAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-actor-principal-guard.adapter"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { SystemPasswordResetAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-password-reset.adapter"
import { AuthorizeCredentialIssuance } from "@open-base/core/system/identity/interface/queries/authorize-credential-issuance"
import { createGroupRoleFixture, type RoleSource } from "@tests/company/group-role.test-support"
import { describe, expect, test } from "vitest"

const now = new Date("2026-06-01T00:00:00.000Z")
const permission = "records:write"
const groupSources = ["unit", "parent-unit", "team"] as const satisfies ReadonlyArray<RoleSource>

type Fixture = Awaited<ReturnType<typeof createGroupRoleFixture>>

/** 文を一つのバッチで流し、通ったかを返す。 */
async function passes(
  database: D1Database,
  statements: ReadonlyArray<D1PreparedStatement>,
): Promise<boolean> {
  return database.batch([...statements]).then(
    () => true,
    () => false,
  )
}

/** 権限を持つ本人について、権限を読む照会の答えを集める。 */
async function readAnswers(fixture: Fixture, source: RoleSource | null) {
  const context = createContext(fixture.database, () => now)
  const roleId = await fixture.role([permission])
  const human = await fixture.account()
  const agent = await fixture.account("agent")
  const credentialId = await fixture.credential(agent.principalId, now)
  if (source !== null) {
    await fixture.give(source, human.id, roleId)
    await fixture.give(source, agent.id, roleId)
  }

  const read = await new AuthorizeSystemRead(context).execute({
    authentication: {
      accountId: human.id,
      tokenVersion: 0,
      issuedAtMs: 200,
      expiresAtMs: Date.now() + 86_400_000,
      machineCredentialId: null,
      identityBindingId: null,
      sessionFamilyId: null,
    },
    at: now,
  })
  if (read === null || read instanceof Error) {
    throw new Error("read authorization is unavailable", { cause: read })
  }
  const readAssertions = read.assertions(now)
  if (readAssertions instanceof Error) {
    throw readAssertions
  }

  const operation = await new AuthorizeHumanOperation(context).execute({
    accountId: human.id,
    tokenVersion: 0,
    sessionFamilyId: null,
    permissions: [permission],
    now,
  })
  const machine = await new AuthorizeMachineOperation(context).prepare({
    actor: {
      accountId: agent.id,
      tokenVersion: 0,
      credentialId,
      issuedAtMs: 200,
    },
    resource: null,
    permissions: [permission],
    now,
  })
  const resolved = await new SystemD1AuthorizationAdapter(context).resolveForAccount({
    accountId: human.id,
    resource: null,
    at: now,
  })
  if (resolved === null || resolved instanceof Error) {
    throw new Error("authorization is unavailable", { cause: resolved })
  }
  const holders = await new ListSystemPermissionHolderAccounts(context).list({
    permissionKey: permission,
    resource: null,
  })
  if (holders instanceof Error) {
    throw holders
  }
  const disclosure = await new AuthorizeSystemAuditDisclosure(context).prepare({
    accountId: human.id,
    tokenVersion: 0,
    sessionFamilyId: null,
    permission,
    purpose: null,
    now,
  })

  return {
    read: [...read.permissionKeys],
    readIsKept: await passes(fixture.database, readAssertions),
    human:
      typeof operation === "string" || operation instanceof Error
        ? operation
        : await passes(fixture.database, operation.assertions),
    machine:
      typeof machine === "string" || machine instanceof Error
        ? machine
        : await passes(fixture.database, machine),
    resolved: [...resolved.permissionKeys],
    isRoleKnown: resolved.roleKeys.includes(`custom:${roleId}`),
    isHolder: holders.includes(human.id),
    disclosure:
      disclosure instanceof Error
        ? disclosure.kind
        : await passes(fixture.database, disclosure.assertions),
  }
}

/** 割り当てを扱える人が、ほかの人のアカウントを操作するときの答えを集める。 */
async function guardAnswers(
  fixture: Fixture,
  props: Readonly<{ actor: RoleSource | null; target: RoleSource | null }>,
) {
  const context = createContext(fixture.database, () => now)
  const roleId = await fixture.role([permission])
  const actor = await fixture.account()
  const target = await fixture.account()
  await fixture.bind(actor.id, await fixture.role(["iam:write"]))
  // 状態の変更は、サインインできる管理者が残ることも確かめる。
  const root = await fixture.account()
  await fixture.bind(root.id, await fixture.role(["system:admin"]))
  await fixture.run(
    "INSERT INTO system_identity_bindings (id, account_id, provider, subject, created_at, activated_at) VALUES (?, ?, 'oidc', ?, 100, 100)",
    crypto.randomUUID(),
    root.id,
    root.id,
  )
  if (props.actor !== null) {
    await fixture.give(props.actor, actor.id, roleId)
  }
  if (props.target !== null) {
    await fixture.give(props.target, target.id, roleId)
  }

  const identityId = crypto.randomUUID()
  await fixture.run(
    "INSERT INTO system_identity_bindings (id, account_id, provider, subject, created_at, activated_at) VALUES (?, ?, 'password', ?, 100, 100)",
    identityId,
    target.id,
    `${identityId}@example.com`,
  )
  await fixture.run(
    "INSERT INTO system_password_credentials (identity_id, password_hash, changed_at, created_at, updated_at) VALUES (?, 'example-hash-before-reset', 100, 100, 100)",
    identityId,
  )
  const passkeyId = crypto.randomUUID()
  await fixture.run(
    "INSERT INTO system_identity_bindings (id, account_id, provider, subject, created_at, activated_at) VALUES (?, ?, 'passkey', ?, 100, 100)",
    passkeyId,
    target.id,
    target.id,
  )
  await fixture.run(
    "INSERT INTO system_identity_profiles (identity_id, email, email_verified, updated_at) VALUES (?, 'you@example.com', 1, 100)",
    passkeyId,
  )

  const provisioned = new SystemAccountProvisioning(context).prepare({
    actorAccountId: actor.id,
    email: `${crypto.randomUUID()}@example.com`,
    roleId: roleId as IamRoleIdValue["value"],
    provider: "passkey",
    now,
  })
  if (provisioned instanceof Error) {
    throw provisioned
  }
  const issuance = { actorAccountId: actor.id, accountId: target.id, now, allowSelf: false }
  const enrollment = await new IssuePasskeyEnrollment(context, {
    enrollments: new SystemPasskeyEnrollmentAdapter(context),
  }).execute({ accountId: target.id, reason: "reissue", issuedByAccountId: actor.id, now })

  return {
    roleGuard: await passes(fixture.database, [
      new SystemActorRoleGuardAdapter(context).prepare({
        actorAccountId: actor.id,
        storedRoleId: roleId,
      }),
    ]),
    provisioning: await passes(fixture.database, [
      provisioned.accountStatement,
      ...provisioned.identityStatements,
    ]),
    coverage: await new CheckActorAccountCoverage(context).check(actor.id, target.id),
    coverageIsKept: await passes(fixture.database, [
      new CheckActorAccountCoverage(context).prepare(actor.id, target.id),
    ]),
    issuance: await new AuthorizeCredentialIssuance(context).canIssue(issuance),
    issuanceIsKept: await context.var.database
      .batch([new AuthorizeCredentialIssuance(context).prepare(issuance)])
      .then(
        () => true,
        () => false,
      ),
    enrollment:
      enrollment instanceof ForbiddenError
        ? "forbidden"
        : enrollment instanceof Error
          ? enrollment
          : "issued",
    principal: await passes(fixture.database, [
      new SystemActorPrincipalGuardAdapter(context).prepare(actor.id, target.principalId),
    ]),
    password: await new SystemPasswordResetAdapter(context).reset({
      actorAccountId: actor.id,
      targetAccountId: target.id,
      passwordHash: "example-hash-after-reset",
      now,
      auditStatements: [],
    }),
    status: await new SystemAccountCatalogRepository(context).setStatus({
      actorAccountId: actor.id,
      expected: {
        id: target.id,
        status: "active",
        tokenVersion: await fixture.database
          .prepare("SELECT token_version FROM system_accounts WHERE id = ?")
          .bind(target.id)
          .first<number>("token_version")
          .then((version) => version ?? -1),
        createdAt: new Date(100),
        updatedAt: await fixture.database
          .prepare("SELECT updated_at FROM system_accounts WHERE id = ?")
          .bind(target.id)
          .first<number>("updated_at")
          .then((at) => new Date(at ?? -1)),
      },
      status: "suspended",
      now,
      auditStatements: [],
    }),
  }
}

describe("権限を読む照会", () => {
  const held = {
    read: [permission],
    readIsKept: true,
    human: true,
    machine: true,
    resolved: [permission],
    isRoleKnown: true,
    isHolder: true,
    disclosure: true,
  }

  test("本人に付けたロールの答えを決め、付けていない人には何も許さない", async () => {
    const fixture = await createGroupRoleFixture()
    expect(await readAnswers(fixture, "account")).toEqual(held)
    expect(await readAnswers(fixture, null)).toEqual({
      read: [],
      readIsKept: true,
      human: "forbidden",
      machine: "forbidden",
      resolved: [],
      isRoleKnown: false,
      isHolder: false,
      disclosure: "forbidden",
    })
  })

  test.each(groupSources)(
    "%s に付けたロールは、本人に付けたときと同じ答えになる",
    async (source) => {
      expect(await readAnswers(await createGroupRoleFixture(), source)).toEqual(held)
    },
  )
})

describe("ほかの人のアカウントを操作する前の確かめ", () => {
  const allowed = {
    roleGuard: true,
    provisioning: true,
    coverage: true,
    coverageIsKept: true,
    issuance: true,
    issuanceIsKept: true,
    enrollment: "issued",
    principal: true,
    password: "reset",
    status: "updated",
  }

  test.each(["account", ...groupSources] as const)(
    "%s で権限を持つ人は、同じ権限を持つ人のアカウントを扱える",
    async (source) => {
      const fixture = await createGroupRoleFixture()
      expect(await guardAnswers(fixture, { actor: source, target: "account" })).toEqual(allowed)
      expect(await guardAnswers(fixture, { actor: "account", target: source })).toEqual(allowed)
    },
  )

  test.each(["account", ...groupSources] as const)(
    "%s で自分より強くなった人の、パスワード、ログイン方法、機械の資格、状態は変えられない",
    async (source) => {
      const fixture = await createGroupRoleFixture()
      expect(await guardAnswers(fixture, { actor: null, target: source })).toEqual({
        roleGuard: false,
        provisioning: false,
        coverage: false,
        coverageIsKept: false,
        issuance: false,
        issuanceIsKept: false,
        enrollment: "forbidden",
        principal: false,
        password: "forbidden",
        status: "forbidden",
      })
      expect(
        await fixture.database
          .prepare("SELECT password_hash FROM system_password_credentials")
          .first("password_hash"),
      ).toBe("example-hash-before-reset")
    },
  )
})

describe("グループの一員", () => {
  /** 本人への割り当てを除き、グループから来たロールだけを読む。 */
  const groupRoles = async (fixture: Fixture, accountId: string) =>
    (
      await fixture.database
        .prepare(
          `SELECT group_id, role_id FROM system_account_role_bindings
           WHERE account_id = ? AND group_id IS NOT NULL AND revoked_at IS NULL ORDER BY role_id`,
        )
        .bind(accountId)
        .all<{ group_id: string; role_id: string }>()
    ).results

  test("上の部署のロールは下の部署の人に効き、下の部署のロールとほかの部署のロールは上の人に効かない", async () => {
    const fixture = await createGroupRoleFixture()
    const top = await fixture.unit()
    const middle = await fixture.unit(top)
    const bottom = await fixture.unit(middle)
    const roles = { top: "", middle: "", bottom: "" }
    for (const [name, unit] of [
      ["top", top],
      ["middle", middle],
      ["bottom", bottom],
    ] as const) {
      roles[name] = await fixture.role([`records:${name}`])
      await fixture.bindGroup(unit, roles[name])
    }
    const person = { top: "", middle: "", bottom: "" }
    for (const [name, unit] of [
      ["top", top],
      ["middle", middle],
      ["bottom", bottom],
    ] as const) {
      person[name] = (await fixture.account()).id
      await fixture.employ(person[name], [unit])
    }

    const held = async (accountId: string) =>
      (await groupRoles(fixture, accountId)).map((row) => row.role_id).sort()
    expect(await held(person.top)).toEqual([roles.top])
    expect(await held(person.middle)).toEqual([roles.top, roles.middle].sort())
    expect(await held(person.bottom)).toEqual([roles.top, roles.middle, roles.bottom].sort())
  })

  test("部署のロールは、その下に置いたチームの一員には効かない", async () => {
    const fixture = await createGroupRoleFixture()
    const unit = await fixture.unit()
    const team = await fixture.unit(unit, "chosen")
    const person = await fixture.account()
    await fixture.join(person.id, team)
    await fixture.bindGroup(unit, await fixture.role([permission]))
    expect(await groupRoles(fixture, person.id)).toEqual([])

    const roleId = await fixture.role([permission])
    await fixture.bindGroup(team, roleId)
    expect(await groupRoles(fixture, person.id)).toEqual([{ group_id: team, role_id: roleId }])
  })

  test("所属がチームのIDを指していても、持ち主の選んだ一員でなければ、チームのロールは効かない", async () => {
    const fixture = await createGroupRoleFixture()
    const team = await fixture.unit(null, "chosen")
    const person = await fixture.account()
    await fixture.employ(person.id, [team])
    await fixture.bindGroup(team, await fixture.role([permission]))
    expect(await groupRoles(fixture, person.id)).toEqual([])
  })

  test("兼務の部署が同じ上の部署を持っていても、一つの割り当ては一度だけ数える", async () => {
    const fixture = await createGroupRoleFixture()
    const parent = await fixture.unit()
    const person = await fixture.account()
    await fixture.employ(person.id, [await fixture.unit(parent), await fixture.unit(parent)])
    const roleId = await fixture.role([permission])
    await fixture.bindGroup(parent, roleId)
    expect(await groupRoles(fixture, person.id)).toEqual([{ group_id: parent, role_id: roleId }])
  })

  test("閉じた部署とチーム、取り消した割り当て、退職した人には効かず、休職中の人には効く", async () => {
    const fixture = await createGroupRoleFixture()
    const roleId = await fixture.role([permission])
    const unit = await fixture.unit()
    const team = await fixture.unit(null, "chosen")
    const working = await fixture.account()
    const onLeave = await fixture.account()
    const retired = await fixture.account()
    await fixture.employ(working.id, [unit])
    await fixture.employ(onLeave.id, [unit], "leave")
    await fixture.employ(retired.id, [unit], "retired")
    await fixture.join(working.id, team)
    await fixture.bindGroup(unit, await fixture.role([permission]), 200)
    await fixture.bindGroup(unit, roleId)
    await fixture.bindGroup(team, roleId)

    expect(await groupRoles(fixture, working.id)).toHaveLength(2)
    expect(await groupRoles(fixture, onLeave.id)).toEqual([{ group_id: unit, role_id: roleId }])
    expect(await groupRoles(fixture, retired.id)).toEqual([])

    await fixture.run(
      "UPDATE company_units SET archived_at = '2026-01-01T00:00:00.000Z' WHERE id = ?",
      unit,
    )
    expect(await groupRoles(fixture, working.id)).toEqual([{ group_id: team, role_id: roleId }])
    await fixture.run(
      "UPDATE company_units SET archived_at = '2026-01-01T00:00:00.000Z' WHERE id = ?",
      team,
    )
    expect(await groupRoles(fixture, working.id)).toEqual([])
  })

  test("読んだ後に異動した人の保存は断る", async () => {
    const fixture = await createGroupRoleFixture()
    const context = createContext(fixture.database, () => now)
    const person = await fixture.account()
    await fixture.give("unit", person.id, await fixture.role([permission]))
    const operation = await new AuthorizeHumanOperation(context).execute({
      accountId: person.id,
      tokenVersion: 0,
      sessionFamilyId: null,
      permissions: [permission],
      now,
    })
    if (operation === "forbidden" || operation instanceof Error) {
      throw new Error("authorization is unavailable", { cause: operation })
    }
    expect(await passes(fixture.database, operation.assertions)).toBe(true)

    await fixture.run("UPDATE company_assignments SET unit_id = ?", await fixture.unit())
    expect(await passes(fixture.database, operation.assertions)).toBe(false)
  })

  test("取り消した割り当ては戻せず、ほかの列は書き換えられず、同じロールを二重に付けられない", async () => {
    const fixture = await createGroupRoleFixture()
    const unit = await fixture.unit()
    const roleId = await fixture.role([permission])
    await fixture.bindGroup(unit, roleId)
    await expect(fixture.bindGroup(unit, roleId)).rejects.toThrow("UNIQUE")
    await expect(
      fixture.run("UPDATE system_group_role_bindings SET group_id = 'other'"),
    ).rejects.toThrow("not monotonic")
    await fixture.run("UPDATE system_group_role_bindings SET revoked_at = 200")
    await expect(
      fixture.run("UPDATE system_group_role_bindings SET revoked_at = NULL"),
    ).rejects.toThrow("not monotonic")
    await fixture.bindGroup(unit, roleId)
    await expect(fixture.run("DELETE FROM system_iam_roles WHERE id = ?", roleId)).rejects.toThrow()
  })
})
