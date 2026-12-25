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
const migrationName = names.find((name) => name.endsWith("_payment_requests.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const counterparty = "0b9e3c51-2f4a-4c8e-9d1b-6a7f8e9d0c12"

/** 移行の前の表に、アカウント、口座、購買を入れ、移行を流したDBと、前後の行を返す。 */
async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
  const append = (table: string, id: string, revision: number, extra: object = {}) =>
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
        JSON.stringify({ id, expected_revision: revision - 1, ...extra }),
      )
  const rowsOf = async (table: string) => (await db.prepare(`SELECT * FROM ${table}`).all()).results
  const read = async () => ({
    grants: (
      await db
        .prepare(
          "SELECT role.key AS role, permission.permission_key AS permission FROM system_iam_role_permissions permission INNER JOIN system_iam_roles role ON role.id = permission.role_id ORDER BY role.key, permission.permission_key",
        )
        .all<{ role: string; permission: string }>()
    ).results,
    accounts: await rowsOf("bank_account_revisions"),
    purchases: await rowsOf("purchase_catalog_revisions"),
  })

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  await db.batch([
    append("bank_account_revisions", crypto.randomUUID(), 1, {
      counterparty_id: counterparty,
      number: "1234567",
      status: "active",
    }),
    append("purchase_catalog_revisions", crypto.randomUUID(), 1, {
      counterparty_id: counterparty,
      status: "ordered",
      payment: null,
    }),
  ])
  const before = await read()
  await execSql(db, migration)
  return {
    db,
    before,
    after: await read(),
    append: (id: string, revision: number) => append("payment_request_revisions", id, revision),
  }
}

test("前の口座、購買、付けた権限を変えずに、管理者のロールだけへ支払依頼の権限を足す", async () => {
  const { before, after } = await prepare()
  const added = ["payment_request:read", "payment_request:request", "payment_request:write"].map(
    (permission) => ({ role: "company:root", permission }),
  )
  expect(before.accounts).toHaveLength(1)
  expect(before.purchases).toHaveLength(1)
  expect(after.accounts).toEqual(before.accounts)
  expect(after.purchases).toEqual(before.purchases)
  expect(after.grants).toEqual(expect.arrayContaining([...before.grants, ...added]))
  expect(after.grants).toHaveLength(before.grants.length + added.length)
})

test("版は最新の次だけを受け付け、直すことも消すこともできない", async () => {
  const { db, append } = await prepare()
  const id = crypto.randomUUID()
  await expect(append(id, 2).run()).rejects.toThrow(/catalog_revision_conflict/)
  await db.batch([append(id, 1), append(id, 2)])
  await expect(append(id, 4).run()).rejects.toThrow(/catalog_revision_conflict/)
  await expect(
    db.prepare("UPDATE payment_request_revisions SET snapshot_json='{}'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(db.prepare("DELETE FROM payment_request_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  expect(
    await db.prepare("SELECT count(*) AS count FROM payment_request_revisions").first("count"),
  ).toBe(2)
})
