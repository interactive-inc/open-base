import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-authorization.adapter"

const accountId = new AccountIdValue({ value: "a7cecc94-7329-4e80-823b-025b441a0c21" }).value
const emptyAccountId = new AccountIdValue({ value: "285eb0d4-4786-472e-94cf-c90aab826e20" }).value
const roleId = "ad7c2a56-4864-4d0c-b279-a9e5031921dd"
const bindingId = "9e9b33b0-7299-4457-bd4b-4937f03a1ce7"

test("権限のないAccountも保持し、他Accountの付与件数によらず本人だけを読む", async () => {
  const database = await createLocalD1Database({ schema: "" })
  for (const statement of [
    "CREATE TABLE system_accounts (id TEXT PRIMARY KEY, status TEXT NOT NULL)",
    `CREATE TABLE system_iam_roles (
      id TEXT PRIMARY KEY, key TEXT, kind TEXT, resource_type TEXT, name TEXT,
      created_at INTEGER, updated_at INTEGER
    )`,
    `CREATE TABLE system_iam_role_permissions (
      role_id TEXT, permission_key TEXT, PRIMARY KEY (role_id, permission_key)
    )`,
    `CREATE TABLE system_role_bindings (
      id TEXT PRIMARY KEY, account_id TEXT, role_id TEXT, resource_type TEXT,
      resource_id TEXT, created_at INTEGER, revoked_at INTEGER
    )`,
    "CREATE INDEX system_role_bindings_account_idx ON system_role_bindings(account_id, created_at)",
    `CREATE VIEW system_account_role_bindings AS
      SELECT id, account_id, NULL AS group_id, role_id, resource_type, resource_id, created_at, revoked_at
      FROM system_role_bindings`,
  ]) {
    await database.prepare(statement).run()
  }
  await database.batch([
    database
      .prepare("INSERT INTO system_accounts VALUES (?, 'active'), (?, 'active')")
      .bind(accountId, emptyAccountId),
    database
      .prepare(
        "INSERT INTO system_iam_roles VALUES (?, 'system:reader', 'managed', NULL, 'Reader', 1000, 1000)",
      )
      .bind(roleId),
    database.prepare("INSERT INTO system_iam_role_permissions VALUES (?, 'iam:read')").bind(roleId),
    database
      .prepare("INSERT INTO system_role_bindings VALUES (?, ?, ?, NULL, NULL, 1000, 3000)")
      .bind(bindingId, accountId, roleId),
    database
      .prepare(`WITH RECURSIVE sequence(n) AS (
      SELECT 1 UNION ALL SELECT n + 1 FROM sequence WHERE n < 1000
    ) INSERT INTO system_role_bindings
      SELECT 'other-binding-' || n, 'other-account-' || n, ?, NULL, NULL, 1000, NULL FROM sequence`)
      .bind(roleId),
  ])

  const repository = new SystemD1AuthorizationAdapter(createContext(database))
  const rows = await repository.statementForAccount(accountId).all()
  expect(rows.results).toHaveLength(1)
  expect(rows.meta.rows_read).toBeLessThan(50)
  const graph = await repository.loadForAccount(accountId)
  if (graph === null || graph instanceof Error) {
    throw new Error("authorization unavailable")
  }
  expect(graph.bindings.map((binding) => String(binding.id))).toEqual([bindingId])
  expect(graph.roles.flatMap((role) => role.permissionKeys)).toEqual(["iam:read"])

  const beforeRevocation = repository.resolveGraph(graph, { resource: null, at: new Date(2000) })
  const afterRevocation = repository.resolveGraph(graph, { resource: null, at: new Date(3000) })
  if (beforeRevocation === null || beforeRevocation instanceof Error) {
    throw new Error("authorization unavailable")
  }
  if (afterRevocation === null || afterRevocation instanceof Error) {
    throw new Error("authorization unavailable")
  }
  expect([...beforeRevocation.permissionKeys]).toEqual(["iam:read"])
  expect([...afterRevocation.permissionKeys]).toEqual([])

  const empty = await repository.loadForAccount(emptyAccountId)
  expect(empty).toEqual({ roles: [], bindings: [] })
  await database
    .prepare("UPDATE system_accounts SET status='suspended' WHERE id=?")
    .bind(accountId)
    .run()
  expect(await repository.loadForAccount(accountId)).toBeNull()
  await database.prepare("DELETE FROM system_accounts WHERE id=?").bind(accountId).run()
  expect(await repository.loadForAccount(accountId)).toBeNull()
}, 15000)
