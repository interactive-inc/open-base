import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_invoice_line_counts.sql"))
const prior = names.slice(0, target).map(read).join("\n")
const migration = read(names[target]!)

const id = (suffix: string) => `0f0e0d0c-0b0a-4908-8706-${suffix.padStart(12, "0")}`
const [account, customer, order] = [id("a1"), id("a2"), id("a3")]
const [billed, returned, settled] = [id("b1"), id("b2"), id("c1")]
const tables = [
  "invoice_revisions",
  "invoice_issues",
  "invoice_payment_revisions",
  "invoice_allocations",
]

type Json = Record<string, unknown>

/** 1円の明細を並べた請求書の版。`orderLines` は受注の何行目を請求するか。 */
const invoice = (record: string, revision: number, orderLines: (number | null)[], extra: Json) => ({
  id: record,
  expected_revision: revision - 1,
  kind: "invoice",
  original: null,
  basis: { type: "order", order_id: order },
  counterparty: { id: customer, revision: 1, name: "Example Customer" },
  contact: null,
  issued_on: "2027-04-10",
  due_on: "2027-05-31",
  price_basis: "exclusive",
  lines: orderLines.map((line) => ({
    quantity: 1,
    unit_minor: 1,
    discount_minor: 0,
    amount_minor: 1,
    order_line: line,
  })),
  issuer: { registration_number: "T1234567890123" },
  tax_result: {
    consideration_minor: orderLines.length,
    tax_minor: 0,
    total_minor: orderLines.length,
    groups: [{ tax_minor: 0 }],
  },
  total_minor: orderLines.length,
  status: "draft",
  change: { type: "drafted" },
  ...extra,
})

const issued = {
  status: "issued",
  change: { type: "issued" },
  approval: { application_number: 1 },
}

const payment = (record: string, revision: number, allocations: Json[], type: string) => ({
  id: record,
  expected_revision: revision - 1,
  counterparty: { id: customer },
  received_on: "2027-05-10",
  amount_minor: 10000,
  allocations,
  allocated_minor: allocations.reduce((sum, item) => sum + Number(item.amount_minor), 0),
  status: "active",
  change: { type },
})

const insert = (db: D1Database, table: string, snapshot: Json & { id: string }) =>
  db
    .prepare(
      `INSERT INTO ${table} (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) VALUES (?,?,?,?,?,?,?)`,
    )
    .bind(
      snapshot.id,
      Number(snapshot.expected_revision) + 1,
      account,
      "request",
      crypto.randomUUID(),
      "2027-04-10T00:00:00.000Z",
      JSON.stringify(snapshot),
    )

const lines = (count: number) => Array.from({ length: count }, (_, index) => index + 1)

/** 交付した請求書、返還の請求書、消し込みをやり直した入金の入ったDB。 */
async function filled() {
  const db = await createLocalD1Database({ schema: prior })
  await execSql(
    db,
    `INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES ('${account}','active',0,1,1);`,
  )
  const credit = { kind: "return", basis: null, original: { invoice_id: billed }, due_on: null }
  await db.batch([
    insert(db, "invoice_revisions", invoice(billed, 1, [1, 2, 3, null], {})),
    insert(db, "invoice_revisions", invoice(billed, 2, [1, 2, 3, null], issued)),
    insert(db, "invoice_revisions", invoice(returned, 1, [null], credit)),
    insert(db, "invoice_revisions", invoice(returned, 2, [null], { ...credit, ...issued })),
    insert(
      db,
      "invoice_payment_revisions",
      payment(settled, 1, [{ invoice_id: billed, amount_minor: 1 }], "recorded"),
    ),
    insert(
      db,
      "invoice_payment_revisions",
      payment(settled, 2, [{ invoice_id: billed, amount_minor: 2 }], "reallocated"),
    ),
  ])

  return db
}

const readAll = async (db: D1Database, sql: (table: string) => string) =>
  Promise.all(tables.map(async (table) => (await db.prepare(sql(table)).all()).results))

const rowsOf = (db: D1Database) =>
  readAll(db, (table) => `SELECT rowid, * FROM ${table} ORDER BY rowid`)

const shapeOf = async (db: D1Database) => ({
  references: await readAll(
    db,
    (table) => `SELECT * FROM pragma_foreign_key_list('${table}') ORDER BY id, seq`,
  ),
  columns: await readAll(db, (table) => `SELECT * FROM pragma_table_info('${table}') ORDER BY cid`),
  objects: await readAll(
    db,
    (table) =>
      `SELECT type, name FROM sqlite_master WHERE tbl_name = '${table}' ORDER BY type, name`,
  ),
})

test("行、列、索引、trigger、外部キーを保ったまま、明細の件数の上限を外す", async () => {
  const db = await filled()
  const rows = await rowsOf(db)
  const shape = await shapeOf(db)
  expect(rows.map((found) => found.length)).toEqual([4, 2, 2, 2])
  const long = invoice(id("d1"), 1, lines(1001), {})
  await expect(insert(db, "invoice_revisions", long).run()).rejects.toThrow(/CHECK/)

  await execSql(db, migration)

  expect(await rowsOf(db)).toEqual(rows)
  expect(await shapeOf(db)).toEqual(shape)
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
  expect(
    (await db.prepare("SELECT name FROM sqlite_master WHERE name LIKE '_stage%'").all()).results,
  ).toEqual([])
  await insert(db, "invoice_revisions", long).run()
  await expect(
    insert(db, "invoice_revisions", { ...invoice(id("d3"), 1, [], {}), total_minor: 1 }).run(),
  ).rejects.toThrow(/invoice_amount_mismatch/)
})

test("作り直した後も、追記だけ、交付の番号、請求済みの受注の行、消し込みの写しを守る", async () => {
  const db = await filled()
  await execSql(db, migration)

  for (const table of tables) {
    await expect(db.prepare(`DELETE FROM ${table}`).run()).rejects.toThrow(/retained/)
    await expect(db.prepare(`UPDATE ${table} SET rowid = rowid`).run()).rejects.toThrow(/immutable/)
  }

  const again = invoice(id("d1"), 1, [4, 3], {})
  await insert(db, "invoice_revisions", again).run()
  await expect(
    insert(db, "invoice_revisions", { ...again, ...issued, expected_revision: 1 }).run(),
  ).rejects.toThrow(/invoice_order_line_billed/)
  const rest = invoice(id("d2"), 1, [4, null], {})
  await insert(db, "invoice_revisions", rest).run()
  await insert(db, "invoice_revisions", { ...rest, ...issued, expected_revision: 1 }).run()
  expect(
    await db
      .prepare("SELECT number FROM invoice_issues WHERE invoice_id = ?")
      .bind(rest.id)
      .first("number"),
  ).toBe(3)

  await expect(
    db.prepare("INSERT INTO invoice_allocations VALUES (?,2,?,1)").bind(settled, rest.id).run(),
  ).rejects.toThrow(/invoice_allocation_derived/)
  await expect(
    insert(
      db,
      "invoice_payment_revisions",
      payment(settled, 3, [{ invoice_id: billed, amount_minor: 4 }], "reallocated"),
    ).run(),
  ).rejects.toThrow(/invoice_overallocated/)
})

test("100枚を超える請求書への消し込みを、移行の後だけ受け付け、全て写す", async () => {
  const db = await filled()
  const targets = lines(101).map((index) => id(`e${index}`))
  const single = { basis: null }
  await db.batch(
    targets.flatMap((target) => [
      insert(db, "invoice_revisions", invoice(target, 1, [null], single)),
      insert(db, "invoice_revisions", invoice(target, 2, [null], { ...single, ...issued })),
    ]),
  )
  const paid = payment(
    id("d2"),
    1,
    targets.map((invoice_id) => ({ invoice_id, amount_minor: 1 })),
    "recorded",
  )
  await expect(insert(db, "invoice_payment_revisions", paid).run()).rejects.toThrow(/CHECK/)

  await execSql(db, migration)

  await insert(db, "invoice_payment_revisions", paid).run()
  const copied = await db
    .prepare("SELECT count(*) AS n FROM invoice_allocations WHERE payment_id = ?")
    .bind(paid.id)
    .first("n")
  expect(copied).toBe(101)
})
