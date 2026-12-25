import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { QuotationRepository } from "@open-base/core/commerce/quotation/infrastructure/repositories/quotation.repository"
import { IsOpportunityReferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/is-opportunity-referenced-by-quotations"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const sqlOf = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")

/** 名前が `suffix` で終わるmigrationの手前までを当てたDBと、見積の版を足す関数、migrationを当てる関数、照会の計画を読む関数。 */
async function prepare(suffix: string) {
  const migration = names.find((name) => name.endsWith(suffix))!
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
  const append = (id: string, revision: number, change: Readonly<Record<string, string>>) =>
    db
      .prepare(
        "INSERT INTO quotation_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        id,
        revision,
        accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-01-01T00:00:00.000Z",
        JSON.stringify({
          id,
          expected_revision: revision - 1,
          name: "Offer",
          opportunity_id: crypto.randomUUID(),
          customer_id: crypto.randomUUID(),
          customer_revision: 1,
          customer_name: "Buyer",
          currency: "JPY",
          valid_through: "2099-01-01",
          lines: [
            {
              offering_id: crypto.randomUUID(),
              offering_revision: 1,
              offering_name: "Example service",
              quantity: 1,
              unit_minor: 100,
              discount_minor: 0,
            },
          ],
          total_minor: 100,
          terms: "One delivery",
          status: "draft",
          reason: "Prepare",
          ...change,
        }),
      )
      .run()
  const issued: string[] = []
  const context = withRevisionAccess(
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
  )

  return {
    append,
    context,
    migrate: () => execSql(db, sqlOf(migration)),
    rows: async () =>
      (await db.prepare("SELECT * FROM quotation_catalog_revisions ORDER BY rowid").all()).results,
    /** 最後に流した照会が、見積を何で引くか。 */
    planOf: async () =>
      (
        await db
          .prepare(`EXPLAIN QUERY PLAN ${issued.at(-1)}`)
          .bind(...Array.from(issued.at(-1)!.matchAll(/\?/g), () => 1))
          .all<{ detail: string }>()
      ).results.map((step) => step.detail),
  }
}

test("商談の索引は見積の入ったDBに当たって行を変えず、商談で絞る一覧と商談を消す前の確かめが見積の全件を読まない", async () => {
  const { append, context, migrate, rows, planOf } = await prepare("_quotation_opportunity.sql")
  const [deal, other] = [crypto.randomUUID(), crypto.randomUUID()]
  const quotation = crypto.randomUUID()
  await append(quotation, 1, { opportunity_id: deal })
  await append(quotation, 2, { opportunity_id: deal, status: "submitted" })
  await append(crypto.randomUUID(), 1, { opportunity_id: other })
  const before = await rows()
  await migrate()
  expect(before).toHaveLength(3)
  expect(await rows()).toEqual(before)

  const quotations = new QuotationRepository(context)
  const page = { offset: 0, limit: 50, opportunity_id: deal }
  const [latest, ...rest] = await quotations.list({ ...page, history: false })
  expect(latest).toMatchObject({ id: quotation, revision: 2, status: "submitted" })
  expect(rest).toEqual([])
  expect(await planOf()).toContain("SEARCH current USING INDEX quotation_opportunity (<expr>=?)")
  const history = await quotations.list({ ...page, id: quotation, history: true })
  expect(history.map((version) => version.revision)).toEqual([2, 1])

  const isReferenced = new IsOpportunityReferencedByQuotations(context)
  expect(await isReferenced.execute({ opportunityId: other })).toBe(true)
  expect(await planOf()).toEqual(
    expect.arrayContaining([
      expect.stringMatching(
        /^SEARCH quotation_catalog_revisions USING .*INDEX quotation_opportunity/,
      ),
    ]),
  )
  expect(await isReferenced.execute({ opportunityId: crypto.randomUUID() })).toBe(false)
})

test("番号の索引は見積の入ったDBに当たって行を変えず、前からある見積にも後の版で重ならない番号を付けられる", async () => {
  const { append, context, migrate, rows, planOf } = await prepare("_quotation_numbers.sql")
  const [first, second] = [crypto.randomUUID(), crypto.randomUUID()]
  await append(first, 1, {})
  await append(first, 2, { status: "submitted" })
  await append(second, 1, {})
  const before = await rows()
  await migrate()
  expect(before).toHaveLength(3)
  expect(await rows()).toEqual(before)

  await append(first, 3, { number: "Q-001" })
  await append(first, 4, { number: "Q-001" })
  await expect(append(second, 2, { number: "Q-001" })).rejects.toThrow("quotation_number_taken")
  await append(second, 2, { number: "Q-002" })

  const quotations = new QuotationRepository(context)
  const page = { offset: 0, limit: 50, history: false }
  expect(await quotations.list({ ...page, number: "Q-001" })).toMatchObject([
    { id: first, revision: 4, number: "Q-001" },
  ])
  expect(await planOf()).toContain("SEARCH current USING INDEX quotation_number (<expr>=?)")
  expect(await quotations.list({ ...page, number: "Q-00" })).toEqual([])
  expect(await quotations.isNumberTaken(second, "Q-001")).toBe(true)
  expect(await planOf()).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^SEARCH quotation_catalog_revisions USING .*INDEX quotation_number/),
    ]),
  )
  expect(await quotations.isNumberTaken(first, "Q-001")).toBe(false)
})
