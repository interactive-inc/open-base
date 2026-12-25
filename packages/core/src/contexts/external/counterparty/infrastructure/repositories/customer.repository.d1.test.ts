import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

test("担当で絞る一覧の索引は取引先の入ったDBに当たり、担当の無い前の版を残して、全部を読まずに引く", async () => {
  const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((name) => name.endsWith(".sql"))
    .sort()
  const migration = names.find((name) => name.endsWith("_counterparty_owner.sql"))!
  const sqlOf = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
  const db = await createLocalD1Database({
    schema: names
      .filter((name) => name < migration)
      .map(sqlOf)
      .join("\n"),
  })
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const insert = (id: string, extra: object = {}) =>
    db
      .prepare(
        "INSERT INTO counterparty_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,1,?,?,?,?,?)",
      )
      .bind(
        id,
        accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-01-01T00:00:00.000Z",
        JSON.stringify({
          id,
          expected_revision: 0,
          name: "Example",
          aliases: [],
          subject: { type: "organization", id: crypto.randomUUID() },
          status: "active",
          ...extra,
        }),
      )
      .run()
  const plain = crypto.randomUUID()
  const owned = crypto.randomUUID()
  await insert(plain)
  await execSql(db, sqlOf(migration))
  await insert(owned, { owner_employee_id: "employee-1" })

  const issued: string[] = []
  const customers = new CustomerRepository(
    withRevisionAccess(
      createContext({
        prepare: (query) => {
          issued.push(query)
          return db.prepare(query)
        },
        batch: db.batch.bind(db),
      }),
      {
        guards: [],
        accountId,
        requestId: crypto.randomUUID(),
        now: new Date("2026-04-01T00:00:00.000Z"),
        disclose: async () => {},
        audit: () => [],
      },
    ),
  )
  const page = { history: false, offset: 0, limit: 50 }
  const listed = await customers.list({ ...page, owner_employee_id: "employee-1" })
  expect(listed.map(({ id }) => id)).toEqual([owned])

  const plan = await db
    .prepare(`EXPLAIN QUERY PLAN ${issued[0]}`)
    .bind(...Array.from(issued[0]!.matchAll(/\?/g), () => 1))
    .all<{ detail: string }>()
  expect(plan.results[0]?.detail).toContain("INDEX counterparty_owner")
  expect(plan.results.filter(({ detail }) => detail.startsWith("SCAN"))).toEqual([])

  const [before] = await customers.list({ ...page, id: plain })
  expect(before).toMatchObject({ id: plain, revision: 1, name: "Example" })
  expect(before).not.toHaveProperty("owner_employee_id")
})

test("会社の番号は前の取引先の入ったDBに足せ、番号の無い前の版を null で返し、最新の版どうしの重なりだけを断る", async () => {
  const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((name) => name.endsWith(".sql"))
    .sort()
  const target = names.findIndex((name) => name.endsWith("_counterparty_code.sql"))
  const sqlOf = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
  const db = await createLocalD1Database({ schema: names.slice(0, target).map(sqlOf).join("\n") })
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const partyOf = () => ({
    id: crypto.randomUUID(),
    name: "Example",
    aliases: [],
    subject: { type: "organization" as const, id: crypto.randomUUID() },
    status: "active" as "active" | "inactive",
  })
  const insert = (party: { id: string }, revision: number, extra: object = {}) =>
    db
      .prepare(
        "INSERT INTO counterparty_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        party.id,
        revision,
        accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify({ ...party, expected_revision: revision - 1, ...extra }),
      )
      .run()
  const rows = async () =>
    (
      await db
        .prepare("SELECT * FROM counterparty_catalog_revisions ORDER BY record_id, revision")
        .all()
    ).results
  const [first, second] = [partyOf(), partyOf()]
  await insert(first, 1)
  await insert(first, 2, { name: "Renamed" })
  await insert(second, 1)
  const before = await rows()
  await execSql(db, names.slice(target).map(sqlOf).join("\n"))
  expect(before).toHaveLength(3)
  expect(await rows()).toEqual(before)

  const issued: string[] = []
  const customers = new CustomerRepository(
    withRevisionAccess(
      createContext({
        prepare: (query) => {
          issued.push(query)
          return db.prepare(query)
        },
        batch: db.batch.bind(db),
      }),
      {
        guards: [],
        accountId,
        requestId: crypto.randomUUID(),
        now: new Date("2027-04-01T00:00:00.000Z"),
        disclose: async () => {},
        audit: () => [],
      },
    ),
  )
  const page = { history: false, offset: 0, limit: 50 }
  expect(await customers.list({ ...page, id: first.id, history: true })).toMatchObject([
    { revision: 2, code: null },
    { revision: 1, code: null },
  ])

  await insert(first, 3, { code: "C-0001", status: "inactive" })
  issued.length = 0
  expect((await customers.list({ ...page, code: "C-0001" })).map(({ id }) => id)).toEqual([
    first.id,
  ])
  const isCodeTaken = (party: ReturnType<typeof partyOf>, code: string | null) =>
    customers.isCodeTaken(
      new CustomerEntity({
        version: new CustomerChangeValue({ ...party, expected_revision: 1, code }),
      }),
    )
  // 利用を止めた取引先の番号も、手放すまで重なりとみなす。
  expect(await isCodeTaken(second, "C-0001")).toBe(true)
  expect(await isCodeTaken(first, "C-0001")).toBe(false)
  expect(await isCodeTaken(second, "C-0002")).toBe(false)
  expect(await isCodeTaken(second, null)).toBe(false)
  for (const query of issued.slice(0, 2)) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => 1))
      .all<{ detail: string }>()
    const details = plan.results.map(({ detail }) => detail)
    expect(details.join("\n")).toContain("INDEX counterparty_code")
    expect(details.filter((detail) => /^SCAN (current|counterparty)/.test(detail))).toEqual([])
  }

  await expect(insert(second, 2, { code: "C-0001" })).rejects.toThrow(/counterparty_code_taken/)
  await insert(first, 4, { code: null })
  await insert(second, 2, { code: "C-0001" })
  await expect(insert(first, 5, { code: "C-0001" })).rejects.toThrow(/counterparty_code_taken/)
  await insert(first, 5)
})
