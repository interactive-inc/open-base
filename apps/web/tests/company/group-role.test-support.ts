import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

/** ロールの得方。本人への割り当て、所属の部署、その上の部署、入っているチーム。 */
export type RoleSource = "account" | "unit" | "parent-unit" | "team"

/** 人、部署、チーム、ロールを直接置くDB。どの得方でも同じ権限になることを確かめる試験が使う。 */
export async function createGroupRoleFixture(migrated?: D1Database) {
  const database = migrated ?? (await createLocalD1Database())
  const run = (statement: string, ...values: ReadonlyArray<string | number | null>) =>
    database
      .prepare(statement)
      .bind(...values)
      .run()

  const fixture = {
    database,
    run,
    async account(kind: "human" | "agent" = "human") {
      const id = new AccountIdValue({ value: crypto.randomUUID() }).value
      const principalId = crypto.randomUUID()
      await run(
        "INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES (?, 'active', 0, 100, 100)",
        id,
      )
      await run(
        "INSERT INTO system_principals (id, account_id, kind, name, revision, created_at, updated_at) VALUES (?, ?, ?, 'Example', 1, 100, 100)",
        principalId,
        id,
        kind,
      )
      return { id, principalId }
    },
    /** 機械の主体に、今使える資格を一つ渡す。 */
    async credential(principalId: string, at: Date) {
      const id = crypto.randomUUID()
      await run(
        `INSERT INTO system_machine_credentials
           (id, principal_id, name, secret_hash, status, created_at, updated_at, last_used_at)
         VALUES (?, ?, 'Example', ?, 'active', 100, ?, ?)`,
        id,
        principalId,
        id.replaceAll("-", "").repeat(2),
        at.getTime(),
        at.getTime(),
      )
      return id
    },
    async role(permissions: ReadonlyArray<string>) {
      const id = crypto.randomUUID()
      await run(
        "INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at) VALUES (?, ?, 'custom', 'Example', 100, 100)",
        id,
        `custom:${id}`,
      )
      for (const permission of permissions) {
        await run(
          "INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES (?, ?)",
          id,
          permission,
        )
      }
      return id
    },
    async unit(parentId: string | null = null, membership: "appointed" | "chosen" = "appointed") {
      const id = crypto.randomUUID()
      await run(
        "INSERT INTO company_units (id, code, name, kind, parent_id, membership) VALUES (?, ?, 'Example', 'TEAM', ?, ?)",
        id,
        id,
        parentId,
        membership,
      )
      return id
    },
    async employ(
      accountId: string,
      unitIds: ReadonlyArray<string>,
      status: "active" | "leave" | "retired" | "inactive" = "active",
    ) {
      const id = `employee-${crypto.randomUUID()}`
      await run(
        "INSERT INTO company_employees (id, name, created_at, updated_at, account_id, status) VALUES (?, 'Example', 100, 100, ?, ?)",
        id,
        accountId,
        status,
      )
      for (const [index, unitId] of unitIds.entries()) {
        await run(
          "INSERT INTO company_assignments (employee_id, unit_id, type) VALUES (?, ?, ?)",
          id,
          unitId,
          index === 0 ? "primary" : "concurrent",
        )
      }
      return id
    },
    async join(accountId: string, teamId: string) {
      await run(
        "INSERT INTO company_unit_members (unit_id, account_id, role, added_at, added_by_account_id) VALUES (?, ?, 'member', '2026-01-01T00:00:00.000Z', ?)",
        teamId,
        accountId,
        accountId,
      )
    },
    async bind(accountId: string, roleId: string) {
      await run(
        "INSERT INTO system_role_bindings (id, account_id, role_id, created_at) VALUES (?, ?, ?, 100)",
        crypto.randomUUID(),
        accountId,
        roleId,
      )
    },
    async bindGroup(groupId: string, roleId: string, revokedAt: number | null = null) {
      await run(
        "INSERT INTO system_group_role_bindings (id, group_id, role_id, created_at, revoked_at) VALUES (?, ?, ?, 100, ?)",
        crypto.randomUUID(),
        groupId,
        roleId,
        revokedAt,
      )
    },
    /** 選んだ得方で、ロールを一つ渡す。 */
    async give(source: RoleSource, accountId: string, roleId: string) {
      if (source === "account") {
        await fixture.bind(accountId, roleId)
        return
      }
      if (source === "team") {
        const team = await fixture.unit(null, "chosen")
        await fixture.join(accountId, team)
        await fixture.bindGroup(team, roleId)
        return
      }
      const parent = await fixture.unit()
      const unit = await fixture.unit(parent)
      await fixture.employ(accountId, [unit])
      await fixture.bindGroup(source === "unit" ? unit : parent, roleId)
    },
  }

  return fixture
}
