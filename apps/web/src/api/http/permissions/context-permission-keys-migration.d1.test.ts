import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { execSql } from "@system/test/local-d1/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@system/test/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const migrationName = "0028_context_permission_keys.sql"
const prior = readdirSync(directory)
  .filter((name) => name.endsWith(".sql") && name < migrationName)
  .sort()
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")
const roleId = "0b9e3c51-2f4a-4c8e-9d1b-6a7f8e9d0c12"
const keptRowId = "5d2c1b0a-9e8f-4a7b-8c6d-5e4f3a2b1c0d"

async function keys(database: D1Database) {
  const rows = await database
    .prepare(
      "SELECT id, permission_key AS key FROM system_iam_role_permissions WHERE role_id = ?1 ORDER BY permission_key",
    )
    .bind(roleId)
    .all<{ id: string; key: string }>()
  return rows.results
}

test("付与済みの権限を新しいキーへ書き換え、行と重複しない付与を保つ", async () => {
  const database = await createLocalD1Database({ schema: prior })
  await database
    .prepare(
      "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?1,'custom:example','custom','Example',0,0)",
    )
    .bind(roleId)
    .run()
  const grant = (key: string, id?: string) =>
    id === undefined
      ? database
          .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?1,?2)")
          .bind(roleId, key)
      : database
          .prepare(
            "INSERT INTO system_iam_role_permissions(id,role_id,permission_key) VALUES(?1,?2,?3)",
          )
          .bind(id, roleId, key)
  await database.batch([
    grant("apps:publish", keptRowId),
    grant("asset:write"),
    grant("article:verify"),
    grant("customer:read"),
    grant("counterparty:read"),
    grant("performance_review:read:all"),
    grant("response:write"),
    grant("client_project:record"),
    grant("work_execution:manage"),
    grant("asset:manage"),
    grant("document:manage"),
    grant("review:administer"),
    grant("survey:read"),
  ])

  await execSql(database, migration)

  const after = await keys(database)
  expect(after.map((row) => row.key)).toEqual([
    "collection:publish",
    "counterparty:read",
    "document:verify",
    "equipment:write",
    "project:record",
    "review:read:all",
    "routine:manage",
    "survey:read",
    "survey_response:write",
  ])
  expect(after.find((row) => row.key === "collection:publish")?.id).toBe(keptRowId)
}, 120_000)

test("移行後のどのロールにも旧いキーは残らない", async () => {
  const database = await createLocalD1Database()
  const rows = await database
    .prepare(
      `SELECT permission_key AS key FROM system_iam_role_permissions
       WHERE substr(permission_key, 1, instr(permission_key, ':')) IN (
         'apps:', 'asset:', 'article:', 'customer:', 'performance_review:', 'response:',
         'client_project:', 'work_execution:'
       )`,
    )
    .all<{ key: string }>()
  expect(rows.results).toEqual([])
}, 120_000)
