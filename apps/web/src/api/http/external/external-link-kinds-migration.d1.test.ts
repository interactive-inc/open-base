import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const migrationName = "0077_external_link_kinds.sql"
const prior = readdirSync(directory)
  .filter((name) => name.endsWith(".sql") && name < migrationName)
  .sort()
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const first = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d"
const second = "2c3d4e5f-6071-4b8c-9d0e-1f2a3b4c5d6e"
const crm = { kind: "crm-account", id: "A-1" }
const qualified = { kind: "crm.region_account", id: "A-1" }

const owners = [
  { name: "organization", subject: "organization_id" },
  { name: "person", subject: "person_id" },
] as const

type Owner = (typeof owners)[number]
type Link = Readonly<{ kind: string; id: string }>

/** 移行の前の表に外部リンクを持つ版を入れ、移行を流したDBを返す。 */
async function prepare(owner: Owner) {
  const db = await createLocalD1Database({ schema: prior })
  const insert = (id: string, revision: number, links: readonly Link[]) =>
    db
      .prepare(
        `INSERT INTO ${owner.name}_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-01-01T00:00:00.000Z",
        JSON.stringify({
          id,
          expected_revision: revision - 1,
          name: `Example ${revision}`,
          aliases: [],
          corporate_number: null,
          status: "active",
          links,
        }),
      )
  const links = async () =>
    (
      await db
        .prepare(
          `SELECT kind, external_id, ${owner.subject} AS record_id, revision FROM ${owner.name}_links ORDER BY kind, external_id`,
        )
        .all()
    ).results
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  await db.batch([insert(first, 1, []), insert(first, 2, [crm])])
  await expect(insert(second, 1, [qualified]).run()).rejects.toThrow(/CHECK constraint failed/)

  await execSql(db, migration)
  return { db, insert, links }
}

test.each(owners)(
  "$name の外部リンクの写しを残し、点と下線で区切った種類を受け付ける",
  async (owner) => {
    const { insert, links } = await prepare(owner)
    expect(await links()).toEqual([
      { kind: crm.kind, external_id: crm.id, record_id: first, revision: 2 },
    ])
    await insert(first, 3, [crm, qualified, { kind: "a".repeat(100), id: "1" }]).run()
    expect(await links()).toEqual([
      { kind: "a".repeat(100), external_id: "1", record_id: first, revision: 3 },
      { kind: crm.kind, external_id: crm.id, record_id: first, revision: 3 },
      { kind: qualified.kind, external_id: qualified.id, record_id: first, revision: 3 },
    ])

    for (const kind of [
      "a".repeat(101),
      "CRM",
      "crm/account",
      ".crm",
      "crm_",
      "crm..account",
      "crm._account",
      "",
    ]) {
      await expect(insert(first, 4, [{ kind, id: "1" }]).run()).rejects.toThrow(
        /CHECK constraint failed/,
      )
    }
  },
)

test.each(owners)("$name の外部リンクの写しを守るtriggerが残る", async (owner) => {
  const { db, insert, links } = await prepare(owner)
  await expect(insert(second, 1, [crm]).run()).rejects.toThrow(
    new RegExp(`${owner.name}_links|${owner.name}_link_taken`),
  )
  await expect(
    db
      .prepare(
        `INSERT INTO ${owner.name}_links(kind, external_id, ${owner.subject}, revision) VALUES('crm', '1', ?, 2)`,
      )
      .bind(first)
      .run(),
  ).rejects.toThrow(/_link_not_latest/)
  await expect(
    db.prepare(`UPDATE ${owner.name}_links SET external_id = 'B-2'`).run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(db.prepare(`DELETE FROM ${owner.name}_links`).run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  await db.prepare(`DELETE FROM ${owner.name}_revisions WHERE record_id = ?`).bind(first).run()
  expect(await links()).toEqual([])
})
