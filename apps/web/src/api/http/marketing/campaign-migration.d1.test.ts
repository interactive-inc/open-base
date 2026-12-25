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
const migrationName = names.find((name) => name.endsWith("_campaigns.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")
const memberMigration = readFileSync(
  join(directory, names.find((name) => name.endsWith("_campaign_members.sql"))!),
  "utf8",
)

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"

/** 移行の前の表に、アカウントとリードを入れ、移行を流したDBと、前後の行を返す。 */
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
        JSON.stringify({ id, expected_revision: revision - 1, name: "Example", parent_id: null }),
      )
  const read = async () => ({
    grants: (
      await db
        .prepare(
          "SELECT role.key AS role, permission.permission_key AS permission FROM system_iam_role_permissions permission INNER JOIN system_iam_roles role ON role.id = permission.role_id ORDER BY role.key, permission.permission_key",
        )
        .all<{ role: string; permission: string }>()
    ).results,
    leads: (await db.prepare("SELECT * FROM lead_revisions").all()).results,
  })

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  await append("lead_revisions", crypto.randomUUID(), 1).run()
  const before = await read()
  await execSql(db, migration)
  return {
    db,
    before,
    after: await read(),
    append: (id: string, revision: number) => append("campaign_revisions", id, revision),
  }
}

test("前の記録と付けた権限を変えずに、管理者のロールだけへキャンペーンの権限を足す", async () => {
  const { before, after } = await prepare()
  const added = ["campaign:read", "campaign:write"].map((permission) => ({
    role: "company:root",
    permission,
  }))
  expect(before.leads).toHaveLength(1)
  expect(after.leads).toEqual(before.leads)
  expect(after.grants).toEqual(expect.arrayContaining([...before.grants, ...added]))
  expect(after.grants).toHaveLength(before.grants.length + added.length)
})

test("版は最新の次だけを受け付けて直せず、全ての版ごと消せる", async () => {
  const { db, append } = await prepare()
  const id = crypto.randomUUID()
  await expect(append(id, 2).run()).rejects.toThrow(/catalog_revision_conflict/)
  await db.batch([append(id, 1), append(id, 2)])
  await expect(append(id, 4).run()).rejects.toThrow(/catalog_revision_conflict/)
  await expect(db.prepare("UPDATE campaign_revisions SET request_id='x'").run()).rejects.toThrow(
    /catalog_revision_immutable/,
  )
  await db.prepare("DELETE FROM campaign_revisions WHERE record_id=?").bind(id).run()
  expect(await db.prepare("SELECT * FROM campaign_revisions").all()).toMatchObject({ results: [] })
})

test("名簿の表を足しても前のキャンペーンは変わらず、相手とキャンペーンの組は一行に限る", async () => {
  const { db, append } = await prepare()
  const campaign = crypto.randomUUID()
  await append(campaign, 1).run()
  const read = async () => (await db.prepare("SELECT * FROM campaign_revisions").all()).results
  const before = await read()
  await execSql(db, memberMigration)
  expect(before).toHaveLength(1)
  expect(await read()).toEqual(before)

  const member = crypto.randomUUID()
  const insert = (by: string, assignee: string | null) =>
    db
      .prepare(
        "INSERT INTO campaign_members(type,record_id,campaign_id,revision,status,responded_on,assignee_employee_id,created_by_account_id,created_at,updated_by_account_id,updated_at,idempotency_key) VALUES('lead',?1,?2,1,'pending',NULL,?3,?4,?5,?4,?5,?6)",
      )
      .bind(member, campaign, assignee, by, "2027-04-01T00:00:00.000Z", crypto.randomUUID())
      .run()
  await expect(insert(crypto.randomUUID(), null)).rejects.toThrow(/FOREIGN KEY/)
  await expect(insert(account, "unknown")).rejects.toThrow(/FOREIGN KEY/)
  await insert(account, null)
  await expect(insert(account, null)).rejects.toThrow(/UNIQUE/)
})
