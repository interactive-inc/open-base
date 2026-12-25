import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import {
  completedAfter,
  sentAfter,
  signatureOf,
} from "@open-base/core/commerce/signature/test/signature.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const migrationName = names.find((name) => name.endsWith("_signatures.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"

/** 移行の前の表に、アカウントと締結前の契約を入れ、移行を流したDBと、前後の行を返す。 */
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
    contracts: (await db.prepare("SELECT * FROM contract_catalog_revisions").all()).results,
  })

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  await append("contract_catalog_revisions", {
    id: crypto.randomUUID(),
    expected_revision: 0,
    status: "draft",
    change: { type: "drafted" },
    owner_employee_id: null,
  }).run()
  const before = await read()
  await execSql(db, migration)
  return {
    db,
    before,
    after: await read(),
    append: (record: ReturnType<typeof signatureOf>) => append("signature_revisions", record),
  }
}

test("前の契約と付けた権限を変えずに、管理者のロールだけへ署名の権限を足す", async () => {
  const { before, after } = await prepare()
  const added = ["signature:read", "signature:write"].map((permission) => ({
    role: "company:root",
    permission,
  }))
  expect(before.contracts).toHaveLength(1)
  expect(after.contracts).toEqual(before.contracts)
  expect(after.grants).toEqual(expect.arrayContaining([...before.grants, ...added]))
  expect(after.grants).toHaveLength(before.grants.length + added.length)
})

test("版は最新の次だけを受け付けて直せず消せず、外の書類の ID は一つの記録だけが持つ", async () => {
  const { db, append } = await prepare()
  const prepared = signatureOf()
  const sent = sentAfter(prepared)
  await expect(append(sent).run()).rejects.toThrow(/catalog_revision_conflict/)
  await db.batch([append(prepared), append(sent), append(completedAfter(sent))])
  await expect(append(completedAfter(sent)).run()).rejects.toThrow(/catalog_revision_conflict/)
  // 外の書類を持たない記録は、いくつあっても重ならない。
  const other = signatureOf()
  await db.batch([append(other), append(signatureOf())])
  await expect(
    append({ ...sentAfter(other), external_document: sent.external_document }).run(),
  ).rejects.toThrow(/signature_external_document_taken/)
  await append(sentAfter(other)).run()
  await expect(
    db.prepare("UPDATE signature_revisions SET snapshot_json='{}'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(db.prepare("DELETE FROM signature_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
})
