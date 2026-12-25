import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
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
