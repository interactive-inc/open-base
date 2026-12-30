import { expect, test } from "vitest"
import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { toCompanyActorGrants } from "@/api/http/company/to-company-actor-grants"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

test("root role carries the opt-in business permissions so a sole admin can manage them", async () => {
  const database = await createLocalD1Database()
  const rows = await database
    .prepare(
      `SELECT permission.permission_key AS key
       FROM system_iam_role_permissions permission
       INNER JOIN system_iam_roles role ON role.id = permission.role_id
       WHERE role.key = 'company:root'
         AND (permission.permission_key LIKE 'counterparty:%'
           OR permission.permission_key LIKE 'offering:%'
           OR permission.permission_key LIKE 'project:%')
       ORDER BY permission.permission_key`,
    )
    .all<{ key: string }>()
  expect(rows.results.map((row) => row.key)).toEqual([
    "counterparty:read",
    "counterparty:write",
    "offering:read",
    "offering:write",
    "project:read",
    "project:read:all",
    "project:record",
    "project:write",
  ])
})

// system:admin は会社を初期化する資格にしかならない。用意してあるロールが、対応する権限を自分で持つことを確かめる。
test("managed roles hold the permissions their company work needs", async () => {
  const database = await createLocalD1Database()
  const rows = await database
    .prepare(
      `SELECT role.key AS role, permission.permission_key AS permission
       FROM system_iam_roles role
       INNER JOIN system_iam_role_permissions permission ON permission.role_id = role.id
       WHERE role.kind = 'managed'`,
    )
    .all<{ role: string; permission: string }>()
  const grantsOf = (role: string) => {
    const grants = toCompanyActorGrants((permission) =>
      rows.results.some((row) => row.role === role && row.permission === permission),
    )

    return {
      capabilities: grants.capabilities.toSorted(),
      permissions: grants.permissions.toSorted(),
    }
  }

  expect(grantsOf("company:root")).toEqual({
    capabilities: ["company:admin", "company:read", "company:workforce:update", "company:write"],
    permissions: COMPANY_PERMISSION_KEYS.toSorted(),
  })
  expect(grantsOf("company:hr")).toEqual({
    capabilities: ["company:read", "company:workforce:update", "company:write"],
    permissions: COMPANY_PERMISSION_KEYS.filter(
      (key) => !["account_link:write", "employee:attributes:read", "officer:write"].includes(key),
    ).toSorted(),
  })
  expect(grantsOf("company:manager")).toEqual({
    capabilities: ["company:read", "company:workforce:update"],
    permissions: ["employee:read", "employee:write:basic", "org:read"],
  })
  expect(grantsOf("company:member")).toEqual({ capabilities: [], permissions: [] })
})
