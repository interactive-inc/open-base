import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { expect, test } from "vitest"
import { TargetSalesAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-sales.adapter"

const DEALS = 10_050
const ORDERS = 1200

test("期間の商談と受注を件数によらず全て読み、読んだ受注の版を漏らさず監査に渡す", async () => {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const stageId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  await db
    .prepare(
      `INSERT INTO opportunity_stage_revisions VALUES (?1, 1, ?2, 'request', ?1, '2027-04-01T00:00:00.000Z',
      json_object('id', ?1, 'expected_revision', 0, 'name', 'Proposal', 'outcome', 'open', 'probability', 40, 'position', 1, 'status', 'active'))`,
    )
    .bind(stageId, accountId)
    .run()
  const numbered = `WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < ${DEALS}),
    sales AS (SELECT printf('%08x-0000-4000-8000-000000000000', n) AS deal, printf('%08x-0000-4000-8000-000000000001', n) AS orders, n FROM numbers)`
  await db
    .prepare(
      `${numbered} INSERT INTO opportunity_catalog_revisions
      SELECT deal, 1, ?1, 'request', deal, '2027-04-01T00:00:00.000Z',
        json_object('id', deal, 'expected_revision', 0, 'name', 'Deal', 'customer_id', NULL, 'stage_id', ?2, 'close_on', '2027-06-01', 'amount_yen', n)
      FROM sales`,
    )
    .bind(accountId, stageId)
    .run()
  await db
    .prepare(
      `${numbered} INSERT INTO order_catalog_revisions
      SELECT orders, 1, ?1, 'request', orders, '2027-05-01T00:00:00.000Z',
        json_object('id', orders, 'expected_revision', 0, 'status', 'confirmed', 'quotation_id', n, 'application_number', n,
          'agreement', json_object('opportunity_id', deal, 'currency', 'JPY', 'total_minor', n))
      FROM sales WHERE n > ${DEALS - ORDERS}`,
    )
    .bind(accountId)
    .run()

  const disclosed: Readonly<{ id: string; revision: number }>[][] = []
  const sales = await new TargetSalesAdapter(
    withRevisionAccess(createContext(db), {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2027-06-15T01:00:00.000Z"),
      disclose: async (_target, records) => {
        disclosed.push([...records])
      },
      audit: () => [],
    }),
  ).execute({ startsOn: "2027-04-01", endsOn: "2027-09-30", timeZone: "Asia/Tokyo" })

  expect(sales.opportunities).toHaveLength(DEALS)
  expect(sales.orders).toHaveLength(ORDERS)
  expect(sales.orderedOpportunityIds.size).toBe(ORDERS)
  expect(disclosed.map((records) => records.length)).toEqual([1000, 200])
  expect(disclosed.flat().map((record) => record.id)).toEqual(sales.orders.map((order) => order.id))
})
