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
const migrationName = names.find((name) => name.endsWith("_revenue_schedules.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const order = "3d5e7f91-4b6c-4d8e-8f1a-2b3c4d5e6f70"
const plan = "5c7a9b13-2d4e-4f6a-8b8c-9d0e1f2a3b4c"

/** 移行の前の表に、アカウント、受注、請求の予定を入れ、移行を流したDBと、前後の行を返す。 */
async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
  const append = (table: string, id: string, revision: number, extra: object = {}) =>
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
        JSON.stringify({ id, expected_revision: revision - 1, ...extra }),
      )
  const read = async () => ({
    grants: (
      await db
        .prepare(
          "SELECT role.key AS role, permission.permission_key AS permission FROM system_iam_role_permissions permission INNER JOIN system_iam_roles role ON role.id = permission.role_id ORDER BY role.key, permission.permission_key",
        )
        .all<{ role: string; permission: string }>()
    ).results,
    orders: (await db.prepare("SELECT * FROM order_catalog_revisions").all()).results,
    plans: (await db.prepare("SELECT * FROM billing_plan_revisions").all()).results,
  })

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  await db.batch([
    append("order_catalog_revisions", order, 1, {
      quotation_id: crypto.randomUUID(),
      application_number: null,
      status: "confirmed",
      agreement: { customer_id: account, currency: "JPY", total_minor: 1000000, lines: [] },
    }),
    append("billing_plan_revisions", plan, 1, { basis: { type: "order", id: order } }),
  ])
  const before = await read()
  await execSql(db, migration)
  return {
    db,
    before,
    after: await read(),
    append: (id: string, revision: number, basis: object | null = null) =>
      append("revenue_schedule_revisions", id, revision, { basis }),
  }
}

test("前の受注、請求の予定、付けた権限を変えずに、管理者のロールだけへ売上の計上の権限を足す", async () => {
  const { before, after } = await prepare()
  const added = ["revenue:read", "revenue:write"].map((permission) => ({
    role: "company:root",
    permission,
  }))
  expect(before.orders).toHaveLength(1)
  expect(before.plans).toHaveLength(1)
  expect(after.orders).toEqual(before.orders)
  expect(after.plans).toEqual(before.plans)
  expect(after.grants).toEqual(expect.arrayContaining([...before.grants, ...added]))
  expect(after.grants).toHaveLength(before.grants.length + added.length)
})

test("版は最新の次だけを受け付け、直すことも消すこともできない", async () => {
  const { db, append } = await prepare()
  const id = crypto.randomUUID()
  await expect(append(id, 2).run()).rejects.toThrow(/catalog_revision_conflict/)
  await db.batch([append(id, 1), append(id, 2)])
  await expect(append(id, 4).run()).rejects.toThrow(/catalog_revision_conflict/)
  await expect(
    db.prepare("UPDATE revenue_schedule_revisions SET snapshot_json='{}'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(db.prepare("DELETE FROM revenue_schedule_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  expect(
    await db.prepare("SELECT count(*) AS count FROM revenue_schedule_revisions").first("count"),
  ).toBe(2)
})

test("同じ受注の明細、案件、契約の計上は一つだけ置け、後の版と、元の記録の無い計上は断らない", async () => {
  const { append } = await prepare()
  const line = { type: "order", id: order, line_number: 1 }
  const project = { type: "project", id: order }
  const schedule = crypto.randomUUID()
  await append(schedule, 1, line).run()
  await append(schedule, 2, line).run()
  for (const basis of [null, null, { ...line, line_number: 2 }, project]) {
    await append(crypto.randomUUID(), 1, basis).run()
  }
  // 明細の番号を持たない元の記録も、二つは置けない。
  for (const basis of [line, project]) {
    await expect(append(crypto.randomUUID(), 1, basis).run()).rejects.toThrow(/UNIQUE/)
  }
})
