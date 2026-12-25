import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const migrationName = names.find((name) => name.endsWith("_leads.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const role = "0b9e3c51-2f4a-4c8e-9d1b-6a7f8e9d0c12"

/** 移行の前の表に、アカウント、作ったロールの権限、社外の組織を入れ、移行を流したDBと、前後の行を返す。 */
async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
  const append = (table: string, id: string, revision: number) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify({ id, expected_revision: revision - 1, name: "Example Holdings" }),
      )
  const grants = async () =>
    (
      await db
        .prepare(
          "SELECT role.key AS role, permission.permission_key AS permission FROM system_iam_role_permissions permission INNER JOIN system_iam_roles role ON role.id = permission.role_id ORDER BY role.key, permission.permission_key",
        )
        .all<{ role: string; permission: string }>()
    ).results
  const organizations = async () =>
    (await db.prepare("SELECT * FROM organization_revisions").all()).results

  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
      )
      .bind(account),
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:example','custom','Example',0,0)",
      )
      .bind(role),
    db
      .prepare(
        "INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,'organization:read')",
      )
      .bind(role),
    append("organization_revisions", crypto.randomUUID(), 1),
  ])
  const before = { grants: await grants(), organizations: await organizations() }
  await execSql(db, migration)
  return {
    db,
    before,
    after: { grants: await grants(), organizations: await organizations() },
    append: (id: string, revision: number) => append("lead_revisions", id, revision),
  }
}

test("前の記録と付けた権限を変えずに、管理者のロールだけへリードの権限を足す", async () => {
  const { before, after } = await prepare()
  const added = ["lead:read", "lead:write"].map((permission) => ({
    role: "company:root",
    permission,
  }))
  expect(before.organizations).toHaveLength(1)
  expect(after.organizations).toEqual(before.organizations)
  expect(after.grants).toEqual(expect.arrayContaining([...before.grants, ...added]))
  expect(after.grants).toHaveLength(before.grants.length + added.length)
})

test("版は最新の次だけを受け付けて直せず、最新の版は戻らず、消した記録の最新の版だけを消す", async () => {
  const { db, append } = await prepare()
  const first = crypto.randomUUID()
  const second = crypto.randomUUID()
  const heads = async () =>
    (
      await db
        .prepare("SELECT record_id, revision FROM lead_heads ORDER BY revision")
        .all<{ record_id: string; revision: number }>()
    ).results

  await expect(append(first, 2).run()).rejects.toThrow(/catalog_revision_conflict/)
  await db.batch([append(second, 1), append(first, 1), append(first, 2)])
  await expect(append(first, 2).run()).rejects.toThrow(/constraint|catalog_revision/i)
  await expect(append(first, 4).run()).rejects.toThrow(/catalog_revision_conflict/)
  expect(await heads()).toEqual([
    { record_id: second, revision: 1 },
    { record_id: first, revision: 2 },
  ])

  await expect(db.prepare("UPDATE lead_revisions SET request_id='x'").run()).rejects.toThrow(
    /catalog_revision_immutable/,
  )
  await expect(db.prepare("UPDATE lead_heads SET revision=1").run()).rejects.toThrow(
    /catalog_head_backwards/,
  )
  await expect(db.prepare("DELETE FROM lead_heads").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )

  await db.prepare("DELETE FROM lead_revisions WHERE record_id=?").bind(first).run()
  expect(await heads()).toEqual([{ record_id: second, revision: 1 }])
})
