import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { countAuditEvents } from "@tests/count-audit-events"

type Json = Record<string, unknown>

const items = "commerce/inventory/items"
const locations = "commerce/inventory/locations"
const movements = "commerce/inventory/movements"
const stocktakes = "commerce/inventory/stocktakes"
const every = [
  "offering:read",
  "offering:write",
  "inventory:read",
  "inventory:write",
  "inventory:movement",
  "inventory:stocktake",
]

async function setup(permissions: string[] = every) {
  const api = await employedApiFixture(
    "/",
    "inventory,offering,purchase,order,quotation,opportunity,counterparty,organization,contract",
    permissions,
    0,
  )
  const now = new Date(api.fixture.context.env.NOW)
  /** 会社の今日。会社の時刻は日本時間。 */
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
  const save = async (path: string, body: Json, key?: string) => {
    const response = await api.call(path, body, key)
    return { status: response.status, text: await response.text() }
  }
  const list = async (path: string) => {
    const response = await api.call(path)
    if (response.status !== 200) {
      throw new Error(`${path} ${response.status} ${await response.text()}`)
    }
    return (await response.json()) as { data: Json[]; next_offset: number | null }
  }
  const remove = async (path: string, id: unknown, revision: number) => {
    const response = await api.call(
      `${path}/${String(id)}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
    return { status: response.status, text: await response.text() }
  }
  return { ...api, now, today, save, list, remove }
}

/** 商品、品目、二つの置き場を登録する。 */
async function stocked(permissions?: string[]) {
  const api = await setup(permissions)
  const offering = {
    id: crypto.randomUUID(),
    name: "Example part",
    code: "PART",
    type: "product",
    expected_revision: 0,
    status: "active",
  }
  const item = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    offering: { id: offering.id, revision: 1 },
    name: "Example part",
    code: null,
    unit: "piece",
    valuation_method: "moving_average",
    status: "active",
    effective_on: "2020-01-01",
  }
  const locationOf = (name: string) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name,
    code: null,
    status: "active",
    effective_on: "2020-01-01",
  })
  const [main, shelf] = [locationOf("Main"), locationOf("Shelf")]
  for (const [path, body] of [
    ["catalog/offerings", offering],
    [items, item],
    [locations, main],
    [locations, shelf],
  ] as const) {
    expect(await api.save(path, body)).toMatchObject({ status: 200 })
  }
  const movementOf = (patch: Json) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    effective_on: "2020-02-01",
    reason: "Recorded",
    evidence: [],
    ...patch,
  })
  const receipt = (quantity: number, unit_cost_yen: number, patch: Json = {}) =>
    movementOf({
      kind: "receipt",
      location_id: main.id,
      purchase_id: null,
      lines: [{ item_id: item.id, quantity, unit: "piece", unit_cost_yen }],
      ...patch,
    })
  const issue = (quantity: number, patch: Json = {}) =>
    movementOf({
      kind: "issue",
      location_id: main.id,
      order_id: null,
      lines: [{ item_id: item.id, quantity, unit: "piece" }],
      ...patch,
    })
  return { ...api, offering, item, main, shelf, movementOf, receipt, issue }
}

test("入庫、移動、出庫から在庫の数と評価額を計算し、負の在庫は拒む", async () => {
  const { save, list, call, item, main, shelf, movementOf, receipt, issue } = await stocked()
  expect((await save(movements, receipt(10, 100))).status).toBe(200)
  expect((await save(movements, receipt(10, 200))).status).toBe(200)
  const transfer = movementOf({
    kind: "transfer",
    effective_on: "2020-02-02",
    from_location_id: main.id,
    to_location_id: shelf.id,
    lines: [{ item_id: item.id, quantity: 5, unit: "piece" }],
  })
  expect((await save(movements, transfer)).status).toBe(200)
  expect(await save(movements, issue(16, { effective_on: "2020-02-03" }))).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_on_hand_negative"),
  })
  expect((await save(movements, issue(4, { effective_on: "2020-02-03" }))).status).toBe(200)

  const onHand = await call(`commerce/inventory/on-hand?as_of=2020-02-28&item_id=${item.id}`)
  const counted = (await onHand.json()) as { balances: Json[] }
  expect(
    Object.fromEntries(counted.balances.map((row) => [row.location_id, row.quantity])),
  ).toEqual({ [main.id]: 11, [shelf.id]: 5 })
  const valued = await call(`commerce/inventory/valuation?as_of=2020-02-28&item_id=${item.id}`)
  expect(valued.status).toBe(200)
  expect(JSON.stringify(await valued.json())).toContain("2400")
  expect(
    (await call(`commerce/inventory/valuation?as_of=2020-02-28&item_id=${crypto.randomUUID()}`))
      .status,
  ).toBe(404)
  expect((await list(`${movements}?kind=transfer`)).data).toMatchObject([{ id: transfer.id }])
  expect((await list(`${movements}?location_id=${shelf.id}`)).data).toHaveLength(1)
  expect((await call(`${movements}?history=true`)).status).toBe(400)
})

test("棚卸の確定は差の調整を足して期間を締め、直接の棚卸の差異の記録は受け取らない", async () => {
  const { save, call, list, item, main, movementOf, receipt, issue } = await stocked()
  expect((await save(movements, receipt(10, 100))).status).toBe(200)
  const adjustment = crypto.randomUUID()
  const stocktake = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    location_id: main.id,
    counted_on: "2020-02-28",
    status: "fixed",
    lines: [{ item_id: item.id, counted_quantity: 8, unit: "piece" }],
    adjustment_id: adjustment,
    reason: "Month end",
  }
  expect((await save(stocktakes, { ...stocktake, adjustment_id: null })).status).toBe(400)
  expect(await save(stocktakes, stocktake)).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_stocktake_first_revision_invalid"),
  })
  const counting = { ...stocktake, status: "counting", adjustment_id: null }
  expect((await save(stocktakes, counting)).status).toBe(200)
  const fixed = { ...stocktake, expected_revision: 1 }
  expect(await save(stocktakes, fixed)).toMatchObject({ status: 200 })
  expect((await list(`${movements}?id=${adjustment}`)).data).toMatchObject([
    { kind: "adjustment", cause: "count_difference" },
  ])
  expect((await list(`${stocktakes}?location_id=${main.id}`)).data).toHaveLength(1)
  expect(await save(movements, issue(1))).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_period_counted"),
  })
  const forged = movementOf({
    kind: "adjustment",
    effective_on: "2020-03-01",
    location_id: main.id,
    cause: "count_difference",
    stocktake: { id: stocktake.id, revision: 2 },
    lines: [{ item_id: item.id, quantity: -1, unit: "piece" }],
  })
  expect((await call(movements, forged)).status).toBe(400)
})

test("帳簿の数との差が1兆を超える棚卸は409で断り、ちょうど1兆の差は確定する", async () => {
  const { save, item, main, receipt } = await stocked()
  for (let i = 0; i < 2; i++) {
    expect((await save(movements, receipt(600_000_000_000, 1))).status).toBe(200)
  }
  const counting = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    location_id: main.id,
    counted_on: "2020-02-28",
    status: "counting",
    lines: [{ item_id: item.id, counted_quantity: 0, unit: "piece" }],
    adjustment_id: null,
    reason: "Month end",
  }
  expect((await save(stocktakes, counting)).status).toBe(200)
  const fix = (counted_quantity: number) =>
    save(stocktakes, {
      ...counting,
      expected_revision: 1,
      status: "fixed",
      lines: [{ item_id: item.id, counted_quantity, unit: "piece" }],
      adjustment_id: crypto.randomUUID(),
    })
  expect(await fix(199_999_999_999)).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_stocktake_difference_out_of_range"),
  })
  expect((await fix(200_000_000_000)).status).toBe(200)
})

test("商品、購買、受注の参照を確かめ、使っている品目と置き場は消さない", async () => {
  const { save, call, remove, list, db, item, main, shelf, receipt, issue, grant } = await stocked()
  const unknown = { ...item, id: crypto.randomUUID(), offering: { id: item.id, revision: 1 } }
  expect(await save(items, unknown)).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_offering_unavailable"),
  })
  expect(
    await save(items, {
      ...item,
      id: crypto.randomUUID(),
      offering: { ...item.offering, revision: 2 },
    }),
  ).toMatchObject({ status: 409 })
  expect((await list(`${items}?offering_id=${item.offering.id}`)).data).toHaveLength(1)

  // 購買と受注を読めない人は、入出庫から参照できない。
  const purchase = { purchase_id: crypto.randomUUID() }
  const order = { order_id: crypto.randomUUID() }
  expect((await save(movements, receipt(1, 100, purchase))).status).toBe(403)
  expect((await save(movements, issue(1, order))).status).toBe(403)
  await db.batch(["purchase:read", "order:read"].map(grant))
  expect(await save(movements, receipt(1, 100, purchase))).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_purchase_unavailable"),
  })
  expect(await save(movements, issue(1, order))).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_order_unavailable"),
  })

  expect((await save(movements, receipt(1, 100))).status).toBe(200)
  expect(await remove(items, item.id, 1)).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_item_referenced"),
  })
  expect(await remove(locations, main.id, 1)).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_location_referenced"),
  })
  expect((await remove(locations, shelf.id, 2)).status).toBe(409)
  expect((await remove(locations, shelf.id, 1)).status).toBe(200)
  expect(await countAuditEvents(db, "inventory_location.record.deleted", shelf.id)).toBe(1)
  expect((await call(items, undefined, undefined, "inventory")).status).toBe(404)
})

test("入出庫と棚卸の記録には、それぞれの権限が要る", async () => {
  const { save, receipt, main } = await stocked(
    every.filter((key) => key !== "inventory:movement" && key !== "inventory:stocktake"),
  )
  expect((await save(movements, receipt(1, 100))).status).toBe(403)
  expect(
    (
      await save(stocktakes, {
        id: crypto.randomUUID(),
        expected_revision: 0,
        location_id: main.id,
        counted_on: "2020-02-28",
        status: "counting",
        lines: [],
        adjustment_id: null,
        reason: "Month end",
      })
    ).status,
  ).toBe(403)
})
