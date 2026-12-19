import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"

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
    "project:record",
    "project:write",
  ])
})
