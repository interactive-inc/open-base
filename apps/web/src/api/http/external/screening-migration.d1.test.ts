import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import {
  cleared,
  screeningOf,
} from "@open-base/core/external/screening/test/screening.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const migrationName = names.find((name) => name.endsWith("_screenings.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"

/** 移行の前の表に、アカウントと、社外の組織と人物を入れ、移行を流したDBと、前後の行を返す。 */
async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
  const append = (
    table: string,
    record: Readonly<{ id: string; expected_revision: number }> & Record<string, unknown>,
  ) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        record.id,
        record.expected_revision + 1,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify(record),
      )
  const read = async () => ({
    grants: (
      await db
        .prepare(
          "SELECT role.key AS role, permission.permission_key AS permission FROM system_iam_role_permissions permission INNER JOIN system_iam_roles role ON role.id = permission.role_id ORDER BY role.key, permission.permission_key",
        )
        .all<{ role: string; permission: string }>()
    ).results,
    organizations: (await db.prepare("SELECT * FROM organization_revisions").all()).results,
    people: (await db.prepare("SELECT * FROM person_revisions").all()).results,
  })

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  for (const [table, name] of [
    ["organization_revisions", "Example Holdings"],
    ["person_revisions", "Alex Example"],
  ] as const) {
    await append(table, {
      id: crypto.randomUUID(),
      expected_revision: 0,
      name,
      aliases: [],
      external_links: [],
      status: "active",
    }).run()
  }
  const before = await read()
  await execSql(db, migration)
  return {
    db,
    before,
    after: await read(),
    append: (record: ReturnType<typeof screeningOf>) => append("screening_revisions", record),
  }
}

test("前の組織と人物と付けた権限を変えずに、管理者のロールだけへ確認の権限を足す", async () => {
  const { before, after } = await prepare()
  const added = ["screening:read", "screening:request", "screening:write"].map((permission) => ({
    role: "company:root",
    permission,
  }))
  expect(before.organizations).toHaveLength(1)
  expect(before.people).toHaveLength(1)
  expect(after.organizations).toEqual(before.organizations)
  expect(after.people).toEqual(before.people)
  expect(after.grants).toEqual(expect.arrayContaining([...before.grants, ...added]))
  expect(after.grants).toHaveLength(before.grants.length + added.length)
})

test("版は最新の次だけを受け付けて直せず、結果を付けた記録だけを消せない", async () => {
  const { db, append } = await prepare()
  const request = screeningOf()
  const checked = screeningOf(cleared)
  await expect(append({ ...request, expected_revision: 1 }).run()).rejects.toThrow(
    /catalog_revision_conflict/,
  )
  await db.batch([
    append(request),
    append({ ...request, expected_revision: 1 }),
    append(checked),
    append({ ...screeningOf(), id: checked.id, status: "cancelled", expected_revision: 1 }),
  ])
  await expect(append({ ...request, expected_revision: 3 }).run()).rejects.toThrow(
    /catalog_revision_conflict/,
  )
  await expect(
    db.prepare("UPDATE screening_revisions SET snapshot_json='{}'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)

  const remove = (id: string) =>
    db.prepare("DELETE FROM screening_revisions WHERE record_id=?").bind(id).run()
  await expect(remove(checked.id)).rejects.toThrow(/catalog_revision_retained/)
  await remove(request.id)
  expect(
    (
      await db
        .prepare("SELECT record_id, revision FROM screening_revisions ORDER BY revision")
        .all()
    ).results,
  ).toEqual([
    { record_id: checked.id, revision: 1 },
    { record_id: checked.id, revision: 2 },
  ])
})
