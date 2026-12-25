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
const migrationName = names.find((name) => name.endsWith("_affiliation_unknown_end.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const person = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d"
const organization = "2c3d4e5f-6071-4b8c-9d0e-1f2a3b4c5d6e"

type Json = Record<string, unknown>

const affiliationOf = (extra: Json = {}): Json & { id: string } => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  person_id: person,
  organization_id: organization,
  department_id: null,
  title: null,
  starts_on: "2026-04-01",
  ends_on: null,
  ending: null,
  status: "active",
  ...extra,
})

test("所属の版を一つも変えずに残し、終わった日の null を退職と不明にだけ許し、守るtriggerも残す", async () => {
  const db = await createLocalD1Database({ schema: prior })
  const insertInto = (table: string, snapshot: Json) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        snapshot.id,
        Number(snapshot.expected_revision) + 1,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-01-01T00:00:00.000Z",
        JSON.stringify(snapshot),
      )
      .run()
  const insert = (snapshot: Json) => insertInto("affiliation_revisions", snapshot)
  const rows = async () =>
    (await db.prepare("SELECT * FROM affiliation_revisions ORDER BY record_id, revision").all())
      .results
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()

  const current = affiliationOf({ starts_on: "2026-10-01" })
  const moved = affiliationOf({
    ends_on: "2026-10-01",
    ending: { type: "transferred", next_id: current.id },
  })
  await insert(current)
  await insert(moved)
  await insertInto("affiliation_role_revisions", {
    id: crypto.randomUUID(),
    expected_revision: 0,
    affiliation_id: moved.id,
    role: "approver",
    evidence: "business_card",
    checked_on: "2026-04-10",
    status: "active",
  })
  const before = await rows()
  await execSql(db, migration)
  expect(before).toHaveLength(2)
  expect(await rows()).toEqual(before)

  await insert(affiliationOf({ ending: { type: "left" } }))
  const over = affiliationOf({ starts_on: null, ending: { type: "unknown" } })
  await insert(over)
  for (const extra of [
    { ends_on: "2026-10-01" },
    { ending: { type: "transferred", next_id: current.id } },
  ]) {
    await expect(insert(affiliationOf({ status: "voided", ...extra }))).rejects.toThrow(
      /CHECK constraint failed/,
    )
  }
  await expect(insert(affiliationOf())).rejects.toThrow(/affiliation_overlap/)
  await expect(
    insert({ ...over, expected_revision: 1, ends_on: "2026-11-01", ending: { type: "left" } }),
  ).rejects.toThrow(/affiliation_overlap/)
  await expect(insert({ ...over, expected_revision: 1, person_id: account })).rejects.toThrow(
    /affiliation_subject_fixed/,
  )
  await expect(insert({ ...over, expected_revision: 2 })).rejects.toThrow(
    /catalog_revision_conflict/,
  )
  await insert({ ...over, expected_revision: 1, status: "voided" })
  await expect(insert({ ...over, expected_revision: 2 })).rejects.toThrow(/affiliation_voided/)
  await expect(insert({ ...moved, expected_revision: 1, ends_on: "2026-09-01" })).rejects.toThrow(
    /affiliation_transfer_target_invalid/,
  )
  await expect(
    db.prepare("UPDATE affiliation_revisions SET request_id = 'changed'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  for (const id of [current.id, moved.id]) {
    await expect(
      db.prepare("DELETE FROM affiliation_revisions WHERE record_id = ?").bind(id).run(),
    ).rejects.toThrow(/affiliation_referenced/)
  }
})
