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
const migrationName = names.find((name) => name.endsWith("_organization_relations.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"

/** 移行の前の表に、部署のある組織、メモのある組織、どちらも無い組織を入れ、移行を流したDBと、前後の行を返す。 */
async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
  const append = (table: string, id: string, revision: number, content: object) =>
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
        JSON.stringify({ id, expected_revision: revision - 1, ...content }),
      )
  const rows = async (table: string) =>
    (await db.prepare(`SELECT * FROM ${table} ORDER BY record_id, revision`).all()).results
  const read = async () => ({
    organizations: await rows("organization_revisions"),
    departments: await rows("organization_department_revisions"),
    notes: await rows("organization_note_revisions"),
  })

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  const [divided, noted, plain] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()]
  for (const id of [divided, noted, plain]) {
    await append("organization_revisions", id, 1, {
      name: "Example Holdings",
      aliases: [],
      corporate_number: null,
      status: "active",
    }).run()
  }
  await append("organization_department_revisions", crypto.randomUUID(), 1, {
    organization_id: divided,
    periods: [{ starts_on: "2027-04-01", ends_on: null, name: "Sales", parent_id: null }],
    ending: null,
  }).run()
  await append("organization_note_revisions", crypto.randomUUID(), 1, {
    organization_id: noted,
    department_id: null,
    body: "First meeting memo",
    status: "active",
  }).run()
  const before = await read()
  await execSql(db, migration)
  return { db, append, before, after: await read(), divided, noted, plain }
}

test("前の組織、部署、メモを変えず、部署とメモが指す組織はこれまでどおり消せない", async () => {
  const { db, before, after, divided, noted, plain } = await prepare()
  expect(before.organizations).toHaveLength(3)
  expect(after).toEqual(before)
  const remove = (id: string) =>
    db.prepare("DELETE FROM organization_revisions WHERE record_id = ?").bind(id).run()
  await expect(remove(divided)).rejects.toThrow(/catalog_revision_retained:organization_referenced/)
  await expect(remove(noted)).rejects.toThrow(/catalog_revision_retained:organization_referenced/)
  await remove(plain)
  expect(await db.prepare("SELECT count(*) AS count FROM organization_heads").first("count")).toBe(
    2,
  )
})

test("前からある組織どうしの関係を足せ、版は連番で書き換えられず、指す組織を消せない", async () => {
  const { db, append, noted, plain } = await prepare()
  const id = crypto.randomUUID()
  const save = (revision: number, ends_on: string | null = null) =>
    append("organization_relation_revisions", id, revision, {
      from_organization_id: plain,
      to_organization_id: noted,
      kind: "member_of",
      starts_on: null,
      ends_on,
      note: null,
    }).run()
  await expect(save(2)).rejects.toThrow(/catalog_revision_conflict/)
  await save(1)
  await save(2, "2028-04-01")
  await expect(
    db.prepare("UPDATE organization_relation_revisions SET request_id = 'changed'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  const remove = () =>
    db.prepare("DELETE FROM organization_revisions WHERE record_id = ?").bind(plain).run()
  await expect(remove()).rejects.toThrow(/catalog_revision_retained:organization_referenced/)
  await db.prepare("DELETE FROM organization_relation_revisions WHERE record_id = ?").bind(id).run()
  await remove()
  expect(await db.prepare("SELECT 1 FROM organization_relation_revisions").first()).toBeNull()
})
