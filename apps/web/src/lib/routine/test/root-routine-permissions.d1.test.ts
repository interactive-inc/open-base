import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"

test("root role carries routine permissions so a sole admin can manage the routine records", async () => {
  const database = await createLocalD1Database()
  const rows = await database
    .prepare(
      `SELECT permission.permission_key AS key
       FROM system_iam_role_permissions permission
       INNER JOIN system_iam_roles role ON role.id = permission.role_id
       WHERE role.key = 'company:root' AND permission.permission_key LIKE 'routine:%'
       ORDER BY permission.permission_key`,
    )
    .all<{ key: string }>()
  expect(rows.results.map((row) => row.key)).toEqual([
    "routine:manage",
    "routine:read",
    "routine:record",
  ])
})
