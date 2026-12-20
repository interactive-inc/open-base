import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { execSql } from "@system/test/local-d1/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@system/test/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const migrationName = "0070_catalog_heads.sql"
const prior = readdirSync(directory)
  .filter((name) => name.endsWith(".sql") && name < migrationName)
  .sort()
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const first = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d"
const second = "2c3d4e5f-6071-4b8c-9d0e-1f2a3b4c5d6e"
const fresh = "3d4e5f60-7182-4c9d-8e1f-2a3b4c5d6e7f"

const kinds = [
  { name: "organization", subject: "organization_id" },
  { name: "person", subject: "person_id" },
] as const

type Kind = (typeof kinds)[number]

/** 移行の前の版の表に版を入れ、移行を流したDBを返す。 */
async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
  const insert = (kind: Kind, id: string, revision: number, links: readonly string[] = []) =>
    db
      .prepare(
        `INSERT INTO ${kind.name}_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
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
          links: links.map((link) => ({ kind: "crm", id: link })),
        }),
      )
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  await db.batch(
    kinds.flatMap((kind) => [
      insert(kind, first, 1, [`${kind.name}-1`]),
      insert(kind, first, 2, [`${kind.name}-2`]),
      insert(kind, first, 3, [`${kind.name}-3`]),
      insert(kind, second, 1),
    ]),
  )
  await execSql(db, migration)
  const heads = async (kind: Kind) =>
    (
      await db
        .prepare(`SELECT record_id, revision FROM ${kind.name}_heads ORDER BY record_id`)
        .all<{ record_id: string; revision: number }>()
    ).results
  const links = async (kind: Kind) =>
    (
      await db
        .prepare(
          `SELECT external_id, ${kind.subject} AS record_id, revision FROM ${kind.name}_links ORDER BY external_id`,
        )
        .all<{ external_id: string; record_id: string; revision: number }>()
    ).results
  return { db, insert, heads, links }
}

test.each(kinds)("$name の最新の版の表を、記録ごとの版の最大で埋める", async (kind) => {
  const { heads, links } = await prepare()
  expect(await heads(kind)).toEqual([
    { record_id: first, revision: 3 },
    { record_id: second, revision: 1 },
  ])
  expect(await links(kind)).toEqual([
    { external_id: `${kind.name}-3`, record_id: first, revision: 3 },
  ])
})

test.each(kinds)("$name の版は最新の次だけを受け付け、最新の版を一つ進める", async (kind) => {
  const { db, insert, heads, links } = await prepare()
  await insert(kind, first, 4, [`${kind.name}-4`]).run()
  await expect(insert(kind, first, 6).run()).rejects.toThrow(/catalog_revision_conflict/)
  await expect(insert(kind, first, 4).run()).rejects.toThrow(/constraint|catalog_revision/i)
  await expect(insert(kind, fresh, 2).run()).rejects.toThrow(/catalog_revision_conflict/)
  await insert(kind, fresh, 1).run()
  expect(await heads(kind)).toEqual([
    { record_id: first, revision: 4 },
    { record_id: second, revision: 1 },
    { record_id: fresh, revision: 1 },
  ])
  expect(await links(kind)).toEqual([
    { external_id: `${kind.name}-4`, record_id: first, revision: 4 },
  ])
  const revisions = await db
    .prepare(`SELECT max(revision) AS revision FROM ${kind.name}_revisions WHERE record_id = ?`)
    .bind(first)
    .first<number>("revision")
  expect(revisions).toBe(4)
})

test.each(kinds)("$name の最新の版は戻らず、指す版が残る間は消せない", async (kind) => {
  const { db, heads } = await prepare()
  await expect(
    db.prepare(`UPDATE ${kind.name}_heads SET revision = 2 WHERE record_id = ?`).bind(first).run(),
  ).rejects.toThrow(/catalog_head_backwards/)
  await expect(
    db
      .prepare(`UPDATE ${kind.name}_heads SET record_id = ? WHERE record_id = ?`)
      .bind(fresh, first)
      .run(),
  ).rejects.toThrow(/catalog_head_backwards/)
  await expect(
    db.prepare(`DELETE FROM ${kind.name}_heads WHERE record_id = ?`).bind(first).run(),
  ).rejects.toThrow(/catalog_revision_retained/)
  expect(await heads(kind)).toContainEqual({ record_id: first, revision: 3 })
})

test.each(kinds)(
  "$name を全ての版ごと消すと、最新の版の行と外部リンクの写しも消える",
  async (kind) => {
    const { db, insert, heads, links } = await prepare()
    await db.prepare(`DELETE FROM ${kind.name}_revisions WHERE record_id = ?`).bind(first).run()
    expect(await heads(kind)).toEqual([{ record_id: second, revision: 1 }])
    expect(await links(kind)).toEqual([])
    await expect(insert(kind, first, 4).run()).rejects.toThrow(/catalog_revision_conflict/)
    await insert(kind, first, 1).run()
    expect(await heads(kind)).toContainEqual({ record_id: first, revision: 1 })
  },
)
