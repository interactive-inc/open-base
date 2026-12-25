import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
const target = names.findIndex((name) => name.endsWith("_contract_drafts_and_owner.sql"))
const prior = names.slice(0, target).map(read).join("\n")
const migration = read(names[target]!)

type Json = Record<string, unknown>

const [account, other] = [crypto.randomUUID(), crypto.randomUUID()]
const [kept, ended, cancelled] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()]
const original = {
  attachment_id: crypto.randomUUID(),
  sha256: "a".repeat(64),
  file_name: "契約書.pdf",
  content_type: "application/pdf",
  byte_size: 100,
}
const terminated = {
  status: "terminated",
  termination: { notified_on: "2026-08-01", terminated_on: "2026-09-30", initiated_by: "self" },
  deadline_on: null,
}

/** 移行の前の形の契約の版。 */
const contract = (id: string, revision: number, change: Json, extra: Json = {}): Json => ({
  id,
  expected_revision: revision - 1,
  name: "Maintenance",
  reference: null,
  counterparty_id: account,
  counterparty_revision: 1,
  counterparty_name: "Example Customer",
  counterparty_role: "customer",
  kind: "quasi_mandate",
  consumer: false,
  formation: "electronic",
  concluded_on: "2026-03-20",
  starts_on: "2026-04-01",
  ends_on: "2027-03-31",
  renewal: { type: "automatic", term_months: 12, notice_days: 30 },
  termination_notice_days: 60,
  pricing: { method: "recurring", currency: "JPY", amount_minor: 50000, interval: "monthly" },
  pricing_note: null,
  obligations: [{ party: "self", description: "Monthly report", due_on: null }],
  terms: '条文\n"第1条"',
  documents: [original],
  status: "active",
  termination: null,
  change,
  reason: "Signed",
  deadline_on: "2027-03-01",
  ...extra,
})

const versions = [
  contract(kept, 1, { type: "concluded" }),
  contract(ended, 1, { type: "concluded" }),
  contract(
    kept,
    2,
    { type: "amended", agreed_on: "2026-08-01", effective_on: "2026-09-01" },
    { pricing: { method: "none" } },
  ),
  contract(
    kept,
    3,
    { type: "renewed", decided_on: "2027-02-20" },
    { starts_on: "2027-04-01", ends_on: "2028-03-31", deadline_on: "2028-03-01" },
  ),
  contract(ended, 2, { type: "terminated" }, terminated),
  contract(ended, 3, { type: "corrected" }, { ...terminated, reference: "C-002" }),
  contract(cancelled, 1, { type: "concluded" }, { documents: [] }),
  contract(
    cancelled,
    2,
    { type: "voided" },
    { documents: [], status: "voided", deadline_on: null },
  ),
]

const insert = (db: D1Database, snapshot: Json, actor = account) =>
  db
    .prepare(
      "INSERT INTO contract_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
    )
    .bind(
      snapshot.id,
      Number(snapshot.expected_revision) + 1,
      actor,
      crypto.randomUUID(),
      crypto.randomUUID(),
      "2026-04-01T00:00:00.000Z",
      JSON.stringify(snapshot),
    )

/** 締結、変更、更新、解約、訂正、取消の版が入った、移行の前のDB。 */
async function filled() {
  const db = await createLocalD1Database({ schema: prior })
  await db.batch([
    ...[account, other].map((id) =>
      db
        .prepare(
          "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
        )
        .bind(id),
    ),
    ...versions.map((snapshot, index) => insert(db, snapshot, index % 2 ? other : account)),
  ])
  return db
}

type Row = { snapshot_json: string }

const rowsOf = async (db: D1Database) =>
  (
    await db
      .prepare("SELECT rowid, * FROM contract_catalog_revisions ORDER BY rowid")
      .all<Row & Json>()
  ).results.map((row) => ({ ...row, snapshot_json: JSON.parse(row.snapshot_json) as Json }))

const listOf = async (db: D1Database, query: string) => (await db.prepare(query).all()).results

const objectsOf = async (db: D1Database, type: "index" | "trigger") =>
  Object.fromEntries(
    (
      await listOf(
        db,
        `SELECT name, sql FROM sqlite_master WHERE tbl_name='contract_catalog_revisions' AND type='${type}'`,
      )
    ).map((object) => [object.name, object.sql]),
  )

test("これまでの版を、担当の無いものとして全て残し、列、外部キー、索引、triggerを保つ", async () => {
  const db = await filled()
  const rows = await rowsOf(db)
  expect(rows).toHaveLength(versions.length)
  const columns = "SELECT * FROM pragma_table_info('contract_catalog_revisions')"
  const references = "SELECT * FROM pragma_foreign_key_list('contract_catalog_revisions')"
  const shape = [await listOf(db, columns), await listOf(db, references)]
  expect(shape[1]).toMatchObject([{ table: "system_accounts", on_delete: "RESTRICT" }])
  const indexes = await objectsOf(db, "index")
  const triggers = await objectsOf(db, "trigger")
  expect(Object.keys(triggers)).toHaveLength(5)

  await execSql(db, migration)

  expect(await rowsOf(db)).toEqual(
    rows.map((row) => ({
      ...row,
      snapshot_json: { ...row.snapshot_json, owner_employee_id: null },
    })),
  )
  expect([await listOf(db, columns), await listOf(db, references)]).toEqual(shape)
  expect(await listOf(db, "PRAGMA foreign_key_check")).toEqual([])
  expect(await listOf(db, "SELECT name FROM sqlite_master WHERE name LIKE '_stage%'")).toEqual([])
  expect(await objectsOf(db, "index")).toEqual({
    ...indexes,
    contract_status: expect.any(String),
    contract_owner: expect.any(String),
  })
  expect(await objectsOf(db, "trigger")).toEqual({
    ...triggers,
    contract_catalog_concluded_once: expect.any(String),
  })
})

test("移した版を今のコードで読め、履歴も最新の版も前と同じ内容を返す", async () => {
  const db = await filled()
  await execSql(db, migration)
  const contracts = new ContractRepository(
    withRevisionAccess(createContext(db), {
      guards: [],
      accountId: account,
      requestId: crypto.randomUUID(),
      now: new Date("2027-07-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    }),
  )
  const page = { offset: 0, limit: 50 }
  for (const id of [kept, ended, cancelled]) {
    const history = await contracts.list({ ...page, id, history: true })
    expect(history.toReversed()).toMatchObject(
      versions
        .filter((version) => version.id === id)
        .map(({ expected_revision, ...version }) => ({
          ...version,
          revision: Number(expected_revision) + 1,
          owner_employee_id: null,
        })),
    )
    const loaded = await contracts.load(id, crypto.randomUUID())
    expect(loaded.latest?.revision).toBe(history.length)
  }
  const due = await contracts.list({ ...page, history: false, due_from: "2028-01-01" })
  expect(due.map((row) => row.id)).toEqual([kept])
})

test("移した後だけ締結前の版を受け、締結を一度に限り、追記だけと相手と取消を守る", async () => {
  const db = await filled()
  /** 担当の項目を持つ、移行の後の形の版。 */
  const owned = (id: string, revision: number, change: Json, extra: Json = {}) =>
    contract(id, revision, change, { owner_employee_id: null, ...extra })
  const id = crypto.randomUUID()
  const preparing = { status: "draft", concluded_on: null, deadline_on: null }
  const draft = owned(id, 1, { type: "drafted" }, preparing)
  await expect(insert(db, draft).run()).rejects.toThrow(/CHECK/)

  await execSql(db, migration)

  await expect(insert(db, contract(id, 1, { type: "drafted" }, preparing)).run()).rejects.toThrow(
    /CHECK/,
  )
  await insert(db, draft).run()
  await insert(db, { ...draft, expected_revision: 1, terms: null }).run()
  const signed = owned(id, 3, { type: "concluded" }, { owner_employee_id: "employee-1" })
  await insert(db, signed).run()
  for (const refused of [
    { ...signed, expected_revision: 3 },
    { ...draft, expected_revision: 3 },
    owned(kept, 4, { type: "concluded" }),
  ]) {
    await expect(insert(db, refused).run()).rejects.toThrow(/contract_already_concluded/)
  }
  await expect(
    insert(db, owned(crypto.randomUUID(), 1, { type: "drafted" })).run(),
  ).rejects.toThrow(/CHECK/)
  await expect(
    insert(db, owned(crypto.randomUUID(), 1, { type: "corrected" })).run(),
  ).rejects.toThrow(/CHECK/)

  const corrected = owned(kept, 4, { type: "corrected" })
  await expect(insert(db, { ...corrected, expected_revision: 4 }).run()).rejects.toThrow(
    /catalog_revision_conflict/,
  )
  await expect(insert(db, { ...corrected, counterparty_id: other }).run()).rejects.toThrow(
    /contract_counterparty_fixed/,
  )
  await expect(insert(db, owned(cancelled, 3, { type: "corrected" })).run()).rejects.toThrow(
    /contract_voided/,
  )
  await expect(db.prepare("DELETE FROM contract_catalog_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  await expect(
    db.prepare("UPDATE contract_catalog_revisions SET request_id = request_id").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await insert(db, corrected).run()
})
