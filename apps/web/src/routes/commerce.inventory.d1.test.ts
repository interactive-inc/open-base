import { saleRecords } from "@tests/accounting/sale-records"
import { expect, test, vi } from "vitest"
import { captureMethod } from "@tests/capture-method"
import { InventoryAvailabilityAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-availability.adapter"
import { InventoryMovementRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-movement.repository"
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

const dispatches = "commerce/inventory/dispatches"
const availability = "commerce/inventory/availability"

async function tracedStock() {
  const api = await stocked()
  const line = {
    item_id: api.item.id,
    unit: "piece",
    quantity: 4,
    lot_number: "L1",
    expires_on: api.today,
  }
  const incoming = api.receipt(4, 100, { lines: [{ ...line, unit_cost_yen: 100 }] })
  expect(await api.save(movements, incoming)).toMatchObject({ status: 200 })
  const reservation = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    status: "reserved",
    stock: { ...line, location_id: api.main.id, quantity: 3 },
    order_id: null,
    movement_id: null,
    reason: "Reserve",
  }
  const instruction = { ...reservation, status: "instructed", expected_revision: 1 }
  const shipment = {
    ...instruction,
    status: "shipped",
    expected_revision: 2,
    movement_id: crypto.randomUUID(),
  }
  return { ...api, line, reservation, instruction, shipment, incoming }
}

test("引当と出荷指示は実在庫を変えず、出荷したときだけ同じロットの出庫と監査を一度残す", async () => {
  const { save, list, call, db, item, line, issue, reservation, instruction, shipment } =
    await tracedStock()
  const key = crypto.randomUUID()
  expect(await save(dispatches, reservation, key)).toMatchObject({ status: 200 })
  expect((await list(availability)).data).toMatchObject([
    { quantity: 4, reserved: 3, available: 1, lot_number: "L1" },
  ])
  expect((await save(dispatches, { ...shipment, expected_revision: 1 })).status).toBe(409)
  expect(
    (await save(dispatches, { ...instruction, stock: { ...reservation.stock, quantity: 1 } }))
      .status,
  ).toBe(409)
  expect((await save(dispatches, instruction)).status).toBe(200)
  expect((await save(dispatches, reservation, key)).status).toBe(200)
  expect((await save(dispatches, { ...reservation, reason: "Changed" }, key)).status).toBe(409)
  expect((await list(availability)).data).toMatchObject([
    { quantity: 4, reserved: 3, available: 1 },
  ])
  expect((await save(movements, issue(2, { lines: [{ ...line, quantity: 2 }] }))).status).toBe(409)
  expect((await save(movements, issue(1))).status).toBe(409)
  const shipKey = crypto.randomUUID()
  const statuses = await Promise.all([
    save(dispatches, shipment, shipKey),
    save(dispatches, shipment, shipKey),
  ])
  expect(statuses.map((r) => r.status)).toEqual([200, 200])
  expect((await list(availability + "?lot_number=L1")).data).toMatchObject([
    { quantity: 1, reserved: 0, available: 1 },
  ])
  expect(
    (await list(dispatches + "?history=true&id=" + reservation.id)).data.map((r) => r.status),
  ).toEqual(["shipped", "instructed", "reserved"])
  expect((await list(dispatches + "?status=reserved")).data).toEqual([])
  expect(
    (await list(movements + "?kind=issue&lot_number=L1&item_id=" + item.id)).data,
  ).toMatchObject([{ id: shipment.movement_id, lines: [{ lot_number: "L1", quantity: 3 }] }])
  expect(await countAuditEvents(db, "inventory_movement.record.saved", shipment.movement_id)).toBe(
    1,
  )
  expect(await countAuditEvents(db, "inventory_dispatch.record.saved", reservation.id)).toBe(3)
  expect(
    (
      await call(dispatches, {
        ...shipment,
        status: "released",
        expected_revision: 3,
        movement_id: null,
      })
    ).status,
  ).toBe(409)
})

test("同時の過剰引当と在庫の取り崩しを拒み、出庫の失敗は指示と引当を保ち、解除後は再引当できる", async () => {
  const { save, list, main, shelf, line, reservation, incoming, movementOf } = await tracedStock()
  const competitor = { ...reservation, id: crypto.randomUUID() }
  const results = await Promise.all([save(dispatches, reservation), save(dispatches, competitor)])
  expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  const winner = results[0].status === 200 ? reservation : competitor
  const transfer = movementOf({
    kind: "transfer",
    from_location_id: main.id,
    to_location_id: shelf.id,
    lines: [line],
  })
  expect((await save(movements, transfer)).status).toBe(409)
  const instruction = { ...winner, status: "instructed", expected_revision: 1 }
  expect((await save(dispatches, instruction)).status).toBe(200)
  expect(
    (
      await save(dispatches, {
        ...winner,
        status: "shipped",
        movement_id: incoming.id,
        expected_revision: 2,
      })
    ).status,
  ).toBe(409)
  expect((await list(dispatches)).data).toMatchObject([{ status: "instructed" }])
  const release = { ...winner, status: "released", expected_revision: 2 }
  expect((await save(dispatches, release)).status).toBe(200)
  expect((await list(availability)).data).toMatchObject([
    { quantity: 4, reserved: 0, available: 4 },
  ])
  expect((await save(dispatches, { ...reservation, id: crypto.randomUUID() })).status).toBe(200)
})

test("期限の翌日は出荷と引当を止め、解除と廃棄の調整は受け付ける", async () => {
  const { save, call, now, reservation, instruction, shipment, line, main, issue, movementOf } =
    await tracedStock()
  expect((await save(dispatches, reservation)).status).toBe(200)
  expect((await save(dispatches, instruction)).status).toBe(200)
  const tomorrow = new Date(now.getTime() + 86_400_000).toISOString()
  const later = (path: string, body?: Json) =>
    call(path, body, undefined, undefined, undefined, undefined, tomorrow)
  expect(await (await later(availability)).json()).toMatchObject({
    data: [{ quantity: 4, available: 0, reserved: 3 }],
  })
  expect((await later(dispatches, shipment)).status).toBe(409)
  expect(
    (await later(dispatches, { ...reservation, expected_revision: 2, status: "released" })).status,
  ).toBe(200)
  expect((await later(dispatches, { ...reservation, id: crypto.randomUUID() })).status).toBe(409)
  const effective_on = new Date(Date.parse(tomorrow) + 9 * 3600_000).toISOString().slice(0, 10)
  expect((await later(movements, issue(4, { effective_on, lines: [line] }))).status).toBe(409)
  const disposal = movementOf({
    kind: "adjustment",
    location_id: main.id,
    effective_on,
    lines: [{ ...line, quantity: -4 }],
    stocktake: null,
    cause: "damage",
  })
  expect((await later(movements, disposal)).status).toBe(200)
  expect(await (await later(availability)).json()).toMatchObject({ data: [] })
})

test("製造番号は倉庫をまたいで一個。移動、出庫、再送が同じロットを指し、番号と期限をすり替えられない", async () => {
  const { save, list, today, item, receipt, main, shelf, movementOf, issue } = await stocked()
  const line = {
    item_id: item.id,
    unit: "piece",
    quantity: 1,
    serial_number: "S1",
    lot_number: "L1",
    expires_on: today,
  }
  const incoming = receipt(1, 100, { lines: [{ ...line, unit_cost_yen: 100 }] })
  const key = crypto.randomUUID()
  expect((await save(movements, incoming, key)).status).toBe(200)
  expect((await save(movements, incoming, key)).status).toBe(200)
  expect(
    (await save(movements, { ...incoming, id: crypto.randomUUID(), location_id: shelf.id })).status,
  ).toBe(409)
  expect(
    (
      await save(
        movements,
        receipt(1, 100, {
          lines: [{ ...line, serial_number: "S2", unit_cost_yen: 100, expires_on: "2099-01-01" }],
        }),
      )
    ).status,
  ).toBe(409)
  expect(
    (await save(movements, issue(1, { lines: [{ ...line, serial_number: "S3" }] }))).status,
  ).toBe(409)
  expect((await save(movements, issue(2, { lines: [{ ...line, quantity: 2 }] }))).status).toBe(409)
  const transfer = movementOf({
    kind: "transfer",
    from_location_id: main.id,
    to_location_id: shelf.id,
    lines: [line],
  })
  expect(await save(movements, transfer)).toMatchObject({ status: 200 })
  expect((await list(availability + "?serial_number=S1")).data).toMatchObject([
    { location_id: shelf.id, serial_number: "S1", available: 1 },
  ])
  expect((await save(movements, issue(1, { lines: [line], location_id: shelf.id }))).status).toBe(
    200,
  )
  expect((await list(movements + "?serial_number=S1")).data).toHaveLength(3)
  expect((await list(availability)).data).toEqual([])
})

test("受注を指す引当には受注の参照、引当操作には在庫の入出庫、照会には在庫の参照が要る", async () => {
  const { save, list, call, db, grant, role, reservation } = await tracedStock()
  const linked = { ...reservation, order_id: crypto.randomUUID() }
  expect((await save(dispatches, linked)).status).toBe(403)
  await db.batch([grant("order:read")])
  expect((await save(dispatches, linked)).status).toBe(409)
  await db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE role_id=? AND permission_key='inventory:movement'",
    )
    .bind(role)
    .run()
  expect((await save(dispatches, reservation)).status).toBe(403)
  expect((await list(availability)).data).toHaveLength(1)
  await db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE role_id=? AND permission_key='inventory:read'",
    )
    .bind(role)
    .run()
  expect((await call(dispatches)).status).toBe(403)
  expect((await call(availability)).status).toBe(403)
})

test("指示した受注が取り消されたら出荷を拒み、引当を解除できる", async () => {
  const api = await tracedStock()
  const { db, grant, save, list, reservation, instruction, shipment, offering } = api
  await db.batch(
    ["organization:read", "counterparty:read", "counterparty:write", "order:read"].map(grant),
  )
  const sales = await saleRecords(api)
  const order = await sales.order(sales.party.id, offering.id, [3])
  const order_id = order.basis.id
  expect(await save(dispatches, { ...reservation, order_id })).toMatchObject({ status: 200 })
  expect(await save(dispatches, { ...instruction, order_id })).toMatchObject({ status: 200 })
  await order.cancel()
  expect(await save(dispatches, { ...shipment, order_id })).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_order_unavailable"),
  })
  expect((await list(availability)).data).toMatchObject([{ reserved: 3, available: 1 }])
  expect(
    await save(dispatches, { ...reservation, order_id, expected_revision: 2, status: "released" }),
  ).toMatchObject({ status: 200 })
  expect((await list(availability)).data).toMatchObject([{ reserved: 0, available: 4 }])
})

test("棚卸の合計からロットを推測せず、指定したロットの差異を調整してから締める", async () => {
  const { save, list, today, item, main, movementOf, line, reservation } = await tracedStock()
  const count = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    location_id: main.id,
    counted_on: today,
    status: "counting",
    lines: [{ item_id: item.id, counted_quantity: 2, unit: "piece" }],
    adjustment_id: null,
    reason: "Count",
  }
  expect((await save(stocktakes, count)).status).toBe(200)
  const fix = {
    ...count,
    status: "fixed",
    expected_revision: 1,
    adjustment_id: crypto.randomUUID(),
  }
  expect(await save(stocktakes, fix)).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_stocktake_trace_required"),
  })
  const adjust = movementOf({
    kind: "adjustment",
    location_id: main.id,
    effective_on: today,
    stocktake: null,
    cause: "loss",
    lines: [{ ...line, quantity: -2 }],
  })
  expect((await save(dispatches, reservation)).status).toBe(200)
  expect((await save(movements, adjust)).status).toBe(409)
  expect(
    (await save(dispatches, { ...reservation, status: "released", expected_revision: 1 })).status,
  ).toBe(200)
  expect((await save(movements, adjust)).status).toBe(200)
  expect((await save(stocktakes, fix)).status).toBe(200)
  expect((await list(availability)).data).toMatchObject([
    { quantity: 2, reserved: 0, available: 2, lot_number: "L1" },
  ])
})

test.each(["before", "after"])(
  "残数照会の前後に同じ鍵の出荷が確定しても再送の結果を返す (%s)",
  async (stage) => {
    const { db, save, reservation, instruction, shipment, list } = await tracedStock()
    expect((await save(dispatches, reservation)).status).toBe(200)
    expect((await save(dispatches, instruction)).status).toBe(200)
    const key = crypto.randomUUID()
    const execute = captureMethod(InventoryAvailabilityAdapter.prototype, "execute")
    const race = vi
      .spyOn(InventoryAvailabilityAdapter.prototype, "execute")
      .mockImplementationOnce(async function (this: InventoryAvailabilityAdapter, props) {
        const balances = stage === "after" ? await execute(this, props) : null
        expect((await save(dispatches, shipment, key)).status).toBe(200)
        return balances ?? execute(this, props)
      })
    try {
      const replay = await save(dispatches, shipment, key)
      expect(replay.status, replay.text).toBe(200)
      expect(JSON.parse(replay.text)).toEqual({ id: shipment.id, revision: 3 })
    } finally {
      race.mockRestore()
    }
    expect((await list(availability)).data).toMatchObject([{ quantity: 1, reserved: 0 }])
    expect(
      await countAuditEvents(db, "inventory_movement.record.saved", shipment.movement_id),
    ).toBe(1)
    expect(await countAuditEvents(db, "inventory_dispatch.record.saved", reservation.id)).toBe(3)
  },
)

test("引当を経ない出庫でも、確認後から保存までに受注が取り消されたら在庫を減らさない", async () => {
  const api = await tracedStock()
  const { db, grant, save, list, offering, issue, line } = api
  await db.batch(
    ["organization:read", "counterparty:read", "counterparty:write", "order:read"].map(grant),
  )
  const sales = await saleRecords(api)
  const order = await sales.order(sales.party.id, offering.id, [4])
  const direct = issue(4, { order_id: order.basis.id, lines: [line] })
  const commit = captureMethod(InventoryMovementRepository.prototype, "save")
  const race = vi
    .spyOn(InventoryMovementRepository.prototype, "save")
    .mockImplementationOnce(async function (this: InventoryMovementRepository, ...args) {
      await order.cancel()
      return commit(this, ...args)
    })
  try {
    const result = await save(movements, direct)
    expect(race).toHaveBeenCalledOnce()
    expect(result.status, result.text).toBe(409)
  } finally {
    race.mockRestore()
  }
  expect((await list(availability)).data).toMatchObject([{ quantity: 4, available: 4 }])
  expect((await list(movements + "?kind=issue")).data).toEqual([])
  expect(await countAuditEvents(db, "inventory_movement.record.saved", direct.id)).toBe(0)
})

test("閉鎖前に遡る入庫の実数は見せる。置き場を再開するまで引当できない", async () => {
  const { save, list, item, main, receipt, today, db, person } = await stocked()
  const closed = { ...main, status: "closed", effective_on: today, expected_revision: 1 }
  expect((await save(locations, closed)).status).toBe(200)
  expect((await save(movements, receipt(1, 100))).status).toBe(200)
  expect((await list(availability)).data).toMatchObject([{ quantity: 1, available: 0 }])
  const reserve = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    status: "reserved",
    stock: { item_id: item.id, location_id: main.id, quantity: 1, unit: "piece" },
    order_id: null,
    movement_id: null,
    reason: "Reserve",
  }
  expect((await save(dispatches, reserve)).status).toBe(409)
  await expect(
    db
      .prepare(`INSERT INTO inventory_dispatch_revisions
    (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
    VALUES (?, 1, ?, ?, ?, ?, ?)`)
      .bind(
        reserve.id,
        person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify({ ...reserve, effective_on: today }),
      )
      .run(),
  ).rejects.toThrow("inventory_location_not_active")
  expect(
    (await save(locations, { ...closed, status: "active", expected_revision: 2 })).status,
  ).toBe(200)
  expect((await save(dispatches, reserve)).status).toBe(200)
})

test("負の在庫を許した品目でも番号なしの不足とロットの在庫を相殺して置き場を閉鎖できない", async () => {
  const { save, list, db, person, item, issue, main, receipt, today } = await stocked()
  expect(
    (await save(items, { ...item, expected_revision: 1, negative_on_hand: "allow" })).status,
  ).toBe(200)
  expect((await save(movements, issue(1))).status).toBe(200)
  const line = { item_id: item.id, unit: "piece", quantity: 1, lot_number: "A", unit_cost_yen: 100 }
  expect(
    (await save(movements, receipt(1, 100, { effective_on: "2020-02-02", lines: [line] }))).status,
  ).toBe(200)
  expect((await list(availability)).data).toMatchObject([
    { lot_number: null, quantity: -1 },
    { lot_number: "A", quantity: 1 },
  ])
  const closed = {
    ...main,
    status: "closed",
    expected_revision: 1,
    effective_on: today,
    reason: "Close",
  }
  expect(await save(locations, closed)).toMatchObject({
    status: 409,
    text: expect.stringContaining("inventory_location_not_empty"),
  })
  await expect(
    db
      .prepare(`INSERT INTO inventory_location_revisions
    (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
    VALUES (?, 2, ?, ?, ?, ?, ?)`)
      .bind(
        main.id,
        person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(closed),
      )
      .run(),
  ).rejects.toThrow("inventory_location_not_empty")
})

test("在庫10・受注3の引当と直接出庫が競合しても受注残を超えず、出荷時は一度だけ数える", async () => {
  const api = await tracedStock()
  const { db, grant, offering, line, issue, save, call, reservation, instruction, shipment } = api
  await db.batch(["organization:read", "counterparty:read", "counterparty:write"].map(grant))
  const sales = await saleRecords(api)
  const order = await sales.order(sales.party.id, offering.id, [3, 1])
  const order_id = order.basis.id
  const path = dispatches + "?order_id=" + order_id + "&include_order_lines=true"
  expect((await call(path)).status).toBe(403)
  await grant("order:read").run()
  expect(
    await save(
      movements,
      api.receipt(6, 100, { lines: [{ ...line, quantity: 6, unit_cost_yen: 100 }] }),
    ),
  ).toMatchObject({ status: 200 })
  const stock = { ...reservation.stock, order_line: 1, quantity: 2 }
  const direct = (quantity: number, order_line?: number) =>
    issue(quantity, { order_id, lines: [{ ...line, quantity, order_line }] })
  for (const invalid of [direct(1), direct(1, 3), direct(2, 2)]) {
    expect(await save(movements, invalid)).toMatchObject({
      status: 409,
      text: expect.stringContaining("inventory_order_line_unavailable"),
    })
  }
  const reserve = () => save(dispatches, { ...reservation, stock, order_id })
  const competing = await Promise.all([reserve(), save(movements, direct(2, 1))])
  expect(competing.map((result) => result.status).sort((a, b) => a - b)).toEqual([200, 409])
  const check = async (issued: number, reserved: number) => {
    const response = await call(path)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      order_lines: [
        { line_number: 1, issued, reserved, ordered: 3, remaining: 3 - issued - reserved },
        { line_number: 2, remaining: 1 },
      ],
    })
  }
  if (competing[0].status === 200) {
    await check(0, 2)
    expect(await save(dispatches, { ...instruction, stock, order_id })).toMatchObject({
      status: 200,
    })
    const key = crypto.randomUUID()
    for (let i = 0; i < 2; i++) {
      expect(await save(dispatches, { ...shipment, stock, order_id }, key)).toMatchObject({
        status: 200,
      })
    }
  }
  await check(2, 0)
  expect(await save(movements, direct(1, 1))).toMatchObject({ status: 200 })
  expect(await save(movements, direct(1, 1))).toMatchObject({ status: 409 })
  await check(3, 0)
})
