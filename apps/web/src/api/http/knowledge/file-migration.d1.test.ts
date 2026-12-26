import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { fileOf, nextOf } from "@open-base/core/knowledge/file/test/file.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const migrationName = names.find((name) => name.endsWith("_record_files.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const organization = "0b9e3c51-2f4a-4c8e-9d1b-6a7f8e9d0c12"

/** 移行の前の表に、アカウントと社外の組織を入れ、移行を流したDBと、前後の行を返す。 */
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
  const read = async () => {
    const rows = []
    for (const table of [
      "organization_revisions",
      "organization_heads",
      "system_iam_role_permissions",
    ]) {
      rows.push((await db.prepare(`SELECT * FROM ${table}`).all()).results)
    }
    return rows
  }

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  await append("organization_revisions", {
    id: organization,
    expected_revision: 0,
    name: "Example",
    aliases: [],
    corporate_number: null,
    status: "active",
  }).run()
  const before = await read()
  await execSql(db, migration)
  const link = (type: string, recordId: string, fileId: string) =>
    db
      .prepare(
        "INSERT INTO file_links(type,record_id,file_id,linked_by_account_id,linked_at) VALUES(?,?,?,?,'2027-04-01T00:00:00.000Z')",
      )
      .bind(type, recordId, fileId, account)
  return {
    db,
    before,
    after: await read(),
    append: (record: ReturnType<typeof fileOf>) => append("file_revisions", record),
    link,
  }
}

test("前の記録と付けた権限を変えずに、ある記録へファイルを付けられる", async () => {
  const { db, before, after, append, link } = await prepare()
  expect(before[0]).toHaveLength(1)
  expect(before[1]).toHaveLength(1)
  expect(after).toEqual(before)
  const file = fileOf()
  await db.batch([append(file), link("organization", organization, file.id)])
  expect(
    await db
      .prepare(
        `SELECT json_extract(record.snapshot_json, '$.name') AS record, json_extract(file.snapshot_json, '$.name') AS file
         FROM file_links link JOIN organization_revisions record ON record.record_id = link.record_id
         JOIN file_revisions file ON file.record_id = link.file_id`,
      )
      .all()
      .then((result) => result.results),
  ).toEqual([{ record: "Example", file: "Proposal" }])
})

test("版は最新の次だけを受け付けて直せず、付け先のあるファイルは消せない", async () => {
  const { db, append, link } = await prepare()
  const file = fileOf()
  await expect(append(nextOf(file)).run()).rejects.toThrow(/catalog_revision_conflict/)
  await db.batch([append(file), append(nextOf(file)), link("lead", organization, file.id)])
  await expect(append(nextOf(file)).run()).rejects.toThrow(/UNIQUE/)
  await expect(db.prepare("UPDATE file_revisions SET snapshot_json='{}'").run()).rejects.toThrow(
    /catalog_revision_immutable/,
  )
  await expect(db.prepare("UPDATE file_heads SET revision=1").run()).rejects.toThrow(
    /catalog_head_backwards/,
  )
  await expect(db.prepare("DELETE FROM file_heads").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  await expect(db.prepare("DELETE FROM file_revisions").run()).rejects.toThrow(/FOREIGN KEY/)
  await db.batch([db.prepare("DELETE FROM file_links"), db.prepare("DELETE FROM file_revisions")])
  expect(await db.prepare("SELECT count(*) AS count FROM file_heads").first("count")).toBe(0)
})

test("付け先は、あるファイルを一つの記録に一度だけ付け、種類は並べずに文字の形だけを確かめる", async () => {
  const { append, link } = await prepare()
  const file = fileOf()
  await append(file).run()
  await link("anything_new", organization, file.id).run()
  await expect(link("anything_new", organization, file.id).run()).rejects.toThrow(/UNIQUE/)
  await expect(link("lead", organization, crypto.randomUUID()).run()).rejects.toThrow(/FOREIGN KEY/)
  for (const type of ["", "Lead", "lead:1"]) {
    await expect(link(type, organization, file.id).run()).rejects.toThrow(/CHECK/)
  }
  await expect(link("lead", "1", file.id).run()).rejects.toThrow(/CHECK/)
})
