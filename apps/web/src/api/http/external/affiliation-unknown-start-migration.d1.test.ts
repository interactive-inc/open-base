import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const migrationName = "0078_affiliation_unknown_start.sql"
const prior = readdirSync(directory)
  .filter((name) => name.endsWith(".sql") && name < migrationName)
  .sort()
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const person = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d"
const organization = "2c3d4e5f-6071-4b8c-9d0e-1f2a3b4c5d6e"
const department = "3d4e5f60-7182-4c9d-8e1f-2a3b4c5d6e7f"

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

/** 移行の前の表に、異動した所属と、役割を付けた所属を入れ、移行を流したDBを返す。 */
async function prepare() {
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
  const next = affiliationOf({ department_id: department, starts_on: "2026-10-01" })
  const moved = affiliationOf()
  const transferred = {
    ...moved,
    expected_revision: 1,
    ends_on: "2026-10-01",
    ending: { type: "transferred", next_id: next.id },
  }
  await insert(next)
  await insert(moved)
  await insert(transferred)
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
  return { db, insert, rows, before, next, transferred }
}

test("所属の版を一つも変えずに残し、開始日の null を部署を指さない所属にだけ許す", async () => {
  const { insert, rows, before } = await prepare()
  expect(await rows()).toEqual(before)
  await insert(affiliationOf({ starts_on: null, ends_on: "2026-04-01", ending: { type: "left" } }))

  for (const extra of [
    { department_id: department, starts_on: null },
    { starts_on: undefined },
    { starts_on: "" },
    { starts_on: 20260401 },
    { starts_on: "2027-04-01", ends_on: "2027-04-01", ending: { type: "left" } },
    { starts_on: null, ends_on: "2027-04", ending: { type: "left" } },
    { starts_on: null, ends_on: "2027-04-01" },
  ]) {
    await expect(insert(affiliationOf({ person_id: account, ...extra }))).rejects.toThrow(
      /CHECK constraint failed/,
    )
  }
})

test("版の連番、主体の固定、重なり、異動の次の所属、削除を守るtriggerが残る", async () => {
  const { db, insert, next, transferred } = await prepare()
  await expect(insert({ ...transferred, expected_revision: 3 })).rejects.toThrow(
    /catalog_revision_conflict/,
  )
  await expect(
    insert({
      ...transferred,
      expected_revision: 2,
      person_id: account,
      ends_on: null,
      ending: null,
    }),
  ).rejects.toThrow(/affiliation_subject_fixed/)
  await expect(insert(affiliationOf({ starts_on: null }))).rejects.toThrow(/affiliation_overlap/)
  const unknownStart = affiliationOf({ person_id: account, starts_on: null })
  await insert(unknownStart)
  await expect(
    insert(
      affiliationOf({
        person_id: account,
        starts_on: "2020-04-01",
        ends_on: "2021-04-01",
        ending: { type: "left" },
      }),
    ),
  ).rejects.toThrow(/affiliation_overlap/)
  await expect(
    insert(
      affiliationOf({
        person_id: account,
        department_id: department,
        ends_on: "2026-10-01",
        ending: { type: "transferred", next_id: unknownStart.id },
      }),
    ),
  ).rejects.toThrow(/affiliation_transfer_target_invalid/)
  await insert({ ...unknownStart, expected_revision: 1, status: "voided" })
  await expect(insert({ ...unknownStart, expected_revision: 2 })).rejects.toThrow(
    /affiliation_voided/,
  )
  await expect(
    db.prepare("UPDATE affiliation_revisions SET request_id = 'changed'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)

  for (const id of [next.id, transferred.id]) {
    await expect(
      db.prepare("DELETE FROM affiliation_revisions WHERE record_id = ?").bind(id).run(),
    ).rejects.toThrow(/affiliation_referenced/)
  }
})
