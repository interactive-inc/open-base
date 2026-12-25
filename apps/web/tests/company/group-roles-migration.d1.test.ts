import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { createGroupRoleFixture } from "@tests/company/group-role.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { expect, test } from "vitest"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_group_roles.sql"))
const read = (files: ReadonlyArray<string>) =>
  files.map((name) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")).join("\n")

test("行のあるDBへ当てても、割り当ての行は変わらず、だれの権限も増えも減りもしない", async () => {
  const database = await createLocalD1Database({ schema: read(names.slice(0, target)) })
  const fixture = await createGroupRoleFixture(database)
  const person = await fixture.account()
  const other = await fixture.account()
  const parent = await fixture.unit()
  const unit = await fixture.unit(parent)
  const team = await fixture.unit(null, "chosen")
  await fixture.employ(person.id, [unit])
  await fixture.join(person.id, team)
  await fixture.join(other.id, team)
  await fixture.bind(person.id, await fixture.role(["records:read"]))
  await fixture.bind(other.id, await fixture.role(["records:write"]))
  await fixture.bind(other.id, await fixture.role(["records:export"]))
  await fixture.run(
    "UPDATE system_role_bindings SET revoked_at = 200 WHERE rowid = (SELECT max(rowid) FROM system_role_bindings)",
  )
  const bindings = async (source: string, columns = "") =>
    (
      await database
        .prepare(
          `SELECT id, account_id, role_id, resource_type, resource_id, created_at, revoked_at ${columns}
           FROM ${source} ORDER BY id`,
        )
        .all()
    ).results
  const before = await bindings("system_role_bindings")
  expect(before).toHaveLength(3)

  await execSql(database, read(names.slice(target, target + 1)))

  expect(await bindings("system_role_bindings")).toEqual(before)
  expect(await bindings("system_account_role_bindings", ", group_id")).toEqual(
    before.map((row) => ({ ...row, group_id: null })),
  )
  expect(
    (await database.prepare("SELECT group_id, account_id FROM system_group_members").all()).results,
  ).toHaveLength(4)

  const roleId = await fixture.role(["records:approve"])
  await fixture.bindGroup(parent, roleId)
  expect(await bindings("system_account_role_bindings", ", group_id")).toHaveLength(4)
})
