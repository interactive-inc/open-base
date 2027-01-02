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
const migrationName = names.find((name) => name.endsWith("_cost_allocations.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const unit = "0b9e3c51-2f4a-4c8e-9d1b-6a7f8e9d0c12"

test("前の購買、受注、経費、計上した仕訳の最新の版から明細を作り、仕訳の部門を行に写し、行を変えられないままにする", async () => {
  const db = await createLocalD1Database({ schema: prior })
  const append = (table: string, id: string, revision: number, snapshot: object) =>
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
        `2026-04-0${revision}T00:00:00.000Z`,
        JSON.stringify({ id, expected_revision: revision - 1, ...snapshot }),
      )
      .run()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  const purchase = crypto.randomUUID()
  const bought = {
    counterparty_id: crypto.randomUUID(),
    currency: "JPY",
    lines: [{ quantity: 10, unit_minor: 100, amount_minor: 1000 }],
  }
  await append("purchase_catalog_revisions", purchase, 1, { ...bought, status: "requested" })
  await append("purchase_catalog_revisions", purchase, 2, {
    ...bought,
    status: "received",
    notice: { ordered_on: "2026-04-01" },
    receipts: [{ quantities: [3] }, { quantities: [4] }, {}],
    inspections: [{ result: "accepted" }, { result: "rejected" }],
  })
  const order = crypto.randomUUID()
  const agreement = {
    customer_id: crypto.randomUUID(),
    currency: "JPY",
    lines: [
      { offering_id: crypto.randomUUID(), quantity: 2, unit_minor: 500, discount_minor: 100 },
    ],
  }
  await append("order_catalog_revisions", order, 1, { status: "confirmed", agreement })
  await append("order_catalog_revisions", order, 2, { status: "cancelled", agreement })
  const expense = crypto.randomUUID()
  const spent = {
    spent_on: "2026-04-01",
    total_minor: 300,
    tax_result: {
      consideration_minor: 300,
      tax_minor: 0,
      total_minor: 300,
      price_basis: "inclusive",
      groups: [{ tax_minor: 0 }],
    },
    lines: [{ amount_minor: 300 }],
    claimant: { account_id: account, employee_id: crypto.randomUUID() },
    supplier: { status: "unregistered", registration_number: null },
    payee: { registration_number: null },
    evidence: [{ attachment_id: crypto.randomUUID(), sha256: "a".repeat(64) }],
    inputs: [{ attached_on: "2026-04-01", input_days: 0 }],
  }
  await append("expense_revisions", expense, 1, {
    ...spent,
    status: "draft",
    change: { type: "drafted" },
  })
  await append("expense_revisions", expense, 2, {
    ...spent,
    status: "approved",
    change: { type: "approved" },
    approval: { application_number: 1 },
  })
  const post = async (id: string, fields: object) => {
    const entry = { entry_date: "2026-04-01", total_minor: 300, tax: null, ...fields }
    await append("journal_entry_revisions", id, 1, {
      ...entry,
      status: "draft",
      change: { type: "drafted" },
    })
    await append("journal_entry_revisions", id, 2, {
      ...entry,
      status: "posted",
      change: { type: "posted" },
      approval: { application_number: 1 },
    })
  }
  const sides = [
    { side: "debit", account_code: "600", amount_minor: 300, role: "amount" },
    { side: "credit", account_code: "100", amount_minor: 300, role: "amount" },
  ]
  for (const [code, category] of [
    ["600", "expense"],
    ["100", "asset"],
  ]) {
    await append("journal_account_revisions", crypto.randomUUID(), 1, {
      code,
      category,
      status: "active",
      valid_from: "2020-01-01",
      valid_until: null,
      sub_accounts: [],
      change: { type: "registered" },
    })
  }
  const entry = crypto.randomUUID()
  await post(entry, { organization_id: unit, lines: sides })

  await execSql(db, migration)

  const rows = async (statement: string) => (await db.prepare(statement).all()).results
  expect(await rows("SELECT * FROM purchase_lines")).toMatchObject([
    {
      purchase_id: purchase,
      revision: 2,
      status: "received",
      ordered_on: "2026-04-01",
      project_id: null,
      // 不合格の4は数えない。数量を書いていない受領は全量とみなす。
      received_quantity: 13,
      accepted_quantity: 3,
    },
  ])
  expect(await rows("SELECT * FROM order_lines")).toMatchObject([
    {
      order_id: order,
      revision: 2,
      status: "cancelled",
      ordered_at: "2026-04-01T00:00:00.000Z",
      amount_minor: 900,
    },
  ])
  expect(await rows("SELECT * FROM expense_lines")).toMatchObject([
    { expense_id: expense, status: "approved", amount_minor: 300 },
  ])
  expect(
    await rows("SELECT entry_id, project_id, organization_id FROM journal_lines ORDER BY line_no"),
  ).toEqual([
    { entry_id: entry, project_id: null, organization_id: unit },
    { entry_id: entry, project_id: null, organization_id: unit },
  ])
  await expect(db.prepare("UPDATE journal_lines SET amount_minor = 1").run()).rejects.toThrow(
    /catalog_revision_immutable/,
  )
  // 移行の後に計上した仕訳は、行の部門を仕訳の部門より先に使う。
  const project = crypto.randomUUID()
  const next = crypto.randomUUID()
  await post(next, {
    organization_id: unit,
    lines: [{ ...sides[0], project_id: project, organization_id: "other" }, sides[1]],
  })
  expect(
    await rows(
      `SELECT project_id, organization_id FROM journal_lines WHERE entry_id = '${next}' ORDER BY line_no`,
    ),
  ).toEqual([
    { project_id: project, organization_id: "other" },
    { project_id: null, organization_id: unit },
  ])
})
