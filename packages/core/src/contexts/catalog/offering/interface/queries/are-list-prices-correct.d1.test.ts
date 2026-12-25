import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { AreListPricesCorrect } from "@open-base/core/catalog/offering/interface/queries/are-list-prices-correct"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

const offering = crypto.randomUUID()
const plan = crypto.randomUUID()
const wholesale = crypto.randomUUID()

/** 版ごとに標準価格を変えた商品を置く。最新の版は、価格表と通貨と期間で分けた料金を持つ。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const price = (amount: number, extra: object = {}) => ({
    currency: "JPY",
    amount_minor: amount,
    starts_on: "2026-04-01",
    ends_on: null,
    ...extra,
  })
  const versions = [
    [price(90)],
    [
      price(100, { ends_on: "2026-04-30" }),
      price(110, { starts_on: "2026-05-01" }),
      price(80, { price_list_id: wholesale }),
      price(1, { currency: "USD" }),
    ],
  ]
  await db.batch(
    versions.map((prices, index) =>
      db
        .prepare(
          "INSERT INTO offering_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,?,?,?,?)",
        )
        .bind(
          offering,
          index + 1,
          accountId,
          crypto.randomUUID(),
          crypto.randomUUID(),
          "2026-04-01T00:00:00.000Z",
          JSON.stringify({
            id: offering,
            expected_revision: index,
            name: "Example",
            code: "SVC",
            type: "service",
            status: "active",
            plans: [
              { id: crypto.randomUUID(), name: "Other", prices: [price(5)] },
              { id: plan, name: "Standard", prices },
            ],
          }),
        ),
    ),
  )
  const issued: string[] = []
  const query = new AreListPricesCorrect(
    createContext({
      prepare: (text) => {
        issued.push(text)
        return db.prepare(text)
      },
      batch: db.batch.bind(db),
    }),
  )
  return { db, query, issued }
}

const line = { offering_id: offering, offering_revision: 2, plan_id: plan, list_unit_minor: 100 }

test("価格表の単価は、指した版のプランの、その通貨と価格表でその日に有効な料金とだけ一致する", async () => {
  const { query } = await setup()
  const props = {
    currency: "JPY",
    price_list_id: undefined as string | undefined,
    items: [line],
    date: "2026-04-30",
  }
  for (const [change, expected] of [
    [{}, true],
    [{ date: "2026-05-01" }, false],
    [{ date: "2026-05-01", items: [{ ...line, list_unit_minor: 110 }] }, true],
    [{ date: "2026-03-31" }, false],
    [{ items: [{ ...line, list_unit_minor: 99 }] }, false],
    // 指した版の料金と比べ、ほかの版とほかのプランの料金とは比べない。
    [{ items: [{ ...line, offering_revision: 1 }] }, false],
    [{ items: [{ ...line, offering_revision: 1, list_unit_minor: 90 }] }, true],
    [{ items: [{ ...line, list_unit_minor: 5 }] }, false],
    // 価格表の料金と標準価格は混ぜない。
    [{ price_list_id: wholesale }, false],
    [{ price_list_id: wholesale, items: [{ ...line, list_unit_minor: 80 }] }, true],
    [{ items: [{ ...line, list_unit_minor: 80 }] }, false],
    [{ price_list_id: crypto.randomUUID() }, false],
    [{ currency: "USD" }, false],
    [{ currency: "USD", items: [{ ...line, list_unit_minor: 1 }] }, true],
    // 単価の無い明細はプランだけを、プランの無い明細は何も確かめない。
    [{ currency: "EUR", items: [{ ...line, list_unit_minor: undefined }] }, true],
    [{ items: [{ ...line, plan_id: crypto.randomUUID(), list_unit_minor: undefined }] }, false],
    [{ items: [{ offering_id: offering, offering_revision: 2 }] }, true],
    [{ items: [{ ...line, offering_id: crypto.randomUUID() }] }, false],
    [{ items: [line, { ...line, list_unit_minor: 101 }] }, false],
  ] as const) {
    expect(await query.execute({ ...props, ...change }), JSON.stringify(change)).toBe(expected)
  }
})

test("明細が増えても一度に確かめ、商品の版は主キーで引く", async () => {
  const { db, query, issued } = await setup()
  const items = Array.from({ length: 1000 }, () => line)
  const props = { currency: "JPY", price_list_id: undefined, items, date: "2026-04-01" }
  expect(await query.execute(props)).toBe(true)
  expect(
    await query.execute({ ...props, items: [...items, { ...line, list_unit_minor: 101 }] }),
  ).toBe(false)
  expect(issued).toHaveLength(2)
  const plans = await db
    .prepare(`EXPLAIN QUERY PLAN ${issued[0]}`)
    .bind(...Array.from(issued[0]!.matchAll(/\?/g), () => "[]"))
    .all<{ detail: string }>()
  expect(plans.results.map((step) => step.detail)).toContain(
    "SEARCH offering USING INDEX sqlite_autoindex_offering_catalog_revisions_1 (record_id=? AND revision=?)",
  )
})
