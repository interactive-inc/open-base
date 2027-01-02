import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { RecordInventoryMovement } from "@open-base/core/inventory/inventory/application/record-inventory-movement"
import { ReadInventoryOnHand } from "@open-base/core/inventory/inventory/interface/queries/read-inventory-on-hand"
import { ReadInventoryValuation } from "@open-base/core/inventory/inventory/interface/queries/read-inventory-valuation"
import { RecordInventoryItem } from "@open-base/core/inventory/inventory/application/record-inventory-item"
import { RecordInventoryLocation } from "@open-base/core/inventory/inventory/application/record-inventory-location"
import { RecordInventoryStocktake } from "@open-base/core/inventory/inventory/application/record-inventory-stocktake"
import { DeleteInventoryItem } from "@open-base/core/inventory/inventory/application/delete-inventory-item"
import { DeleteInventoryLocation } from "@open-base/core/inventory/inventory/application/delete-inventory-location"
import {
  issueOf,
  itemOf,
  locationOf,
  nextId,
  receiptOf,
  stocktakeOf,
  today,
  transferOf,
} from "@open-base/core/inventory/inventory/test/inventory.test-support"
import { setupInventory } from "@open-base/core/inventory/inventory/test/inventory-d1.test-support"
import { IsOfferingReferencedByInventory } from "@open-base/core/inventory/inventory/interface/queries/is-offering-referenced-by-inventory"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const key = () => crypto.randomUUID()

/** 入口が読む会社の今日と、購買と受注の状態。その照会は経路の試験で確かめる。 */
const movementFacts = { today, isPurchaseReceived: true, receivedItems: [], isOrderConfirmed: true }

/** 品目一つと置き場二つを登録した台帳。 */
async function prepared() {
  const setup = await setupInventory()
  const item = itemOf()
  const main = locationOf()
  const shop = locationOf({ name: "Shop shelf" })
  expect(
    await new RecordInventoryItem(createContext(setup.db), setup).execute({
      isOfferingRegistered: true,
      ...item,
      key: key(),
    }),
  ).toEqual({
    id: item.id,
    revision: 1,
  })
  expect(
    await new RecordInventoryLocation(createContext(setup.db), setup).execute({
      ...main,
      key: key(),
    }),
  ).toEqual({
    id: main.id,
    revision: 1,
  })
  expect(
    await new RecordInventoryLocation(createContext(setup.db), setup).execute({
      ...shop,
      key: key(),
    }),
  ).toEqual({
    id: shop.id,
    revision: 1,
  })
  return { ...setup, item, main, shop }
}

/** 検査を通さずに表へ直接書く。triggerとCHECKが拒むことを確かめるために使う。 */
async function insertRaw(
  db: D1Database,
  table: string,
  accountId: string,
  snapshot: Readonly<{ id: string; expected_revision: number }> & Record<string, unknown>,
) {
  await db
    .prepare(
      `INSERT INTO ${table} (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      snapshot.id,
      snapshot.expected_revision + 1,
      accountId,
      crypto.randomUUID(),
      crypto.randomUUID(),
      new Date().toISOString(),
      JSON.stringify(snapshot),
    )
    .run()
}

test("入出庫を増減の行に分け、ある日の在庫を置き場ごとに返し、再送は同じ記録を返す", async () => {
  const { db, item, main, shop, disclosed, ...c } = await prepared()
  const receipt = receiptOf(main.id, "2027-01-10", [
    { item_id: item.id, quantity: 10, unit_cost_yen: 100 },
  ])
  const receiptKey = key()
  expect(
    await new RecordInventoryMovement(createContext(db), c).execute({
      ...movementFacts,
      ...receipt,
      key: receiptKey,
    }),
  ).toEqual({
    id: receipt.id,
    revision: 1,
  })
  expect(
    await new RecordInventoryMovement(createContext(db), c).execute({
      ...movementFacts,
      ...receipt,
      key: receiptKey,
    }),
  ).toEqual({
    id: receipt.id,
    revision: 1,
  })
  expectFailure(
    await new RecordInventoryMovement(createContext(db), c).execute({
      ...movementFacts,
      ...receipt,
      reason: "Changed",
      key: receiptKey,
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expectFailure(
    await new RecordInventoryMovement(createContext(db), c).execute({
      ...movementFacts,
      ...receipt,
      key: key(),
    }),
    ConflictError,
    "inventory_movement_exists",
  )
  const transfer = transferOf(main.id, shop.id, "2027-01-12", [{ item_id: item.id, quantity: 4 }])
  expect(
    await new RecordInventoryMovement(createContext(db), c).execute({
      ...movementFacts,
      ...transfer,
      key: key(),
    }),
  ).toEqual({
    id: transfer.id,
    revision: 1,
  })
  const rows = await db
    .prepare(
      "SELECT location_id, quantity FROM inventory_entries WHERE movement_id = ? ORDER BY quantity",
    )
    .bind(transfer.id)
    .all()
  expect(rows.results).toEqual([
    { location_id: main.id, quantity: -4 },
    { location_id: shop.id, quantity: 4 },
  ])
  expect(
    await new ReadInventoryOnHand(createContext(db), c).execute({ as_of: "2027-01-11" }),
  ).toEqual({
    as_of: "2027-01-11",
    balances: [{ item_id: item.id, location_id: main.id, quantity: 10 }],
  })
  const later = await new ReadInventoryOnHand(createContext(db), c).execute({
    as_of: "2027-01-31",
    location_id: shop.id,
  })
  expect(later.balances).toEqual([{ item_id: item.id, location_id: shop.id, quantity: 4 }])
  expect(disclosed.at(-1)).toEqual({
    target: "inventory_item",
    records: [{ id: item.id, revision: 1 }],
  })
})

test("負の在庫になる入出庫は、ドメインを通さずに書いてもtriggerが拒む", async () => {
  const { db, accountId, item, main, ...c } = await prepared()
  const receipt = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 5 }])
  await new RecordInventoryMovement(createContext(db), c).execute({
    ...movementFacts,
    ...receipt,
    key: key(),
  })
  await new RecordInventoryMovement(createContext(db), c).execute({
    ...movementFacts,
    ...issueOf(main.id, "2027-01-20", [{ item_id: item.id, quantity: 5 }]),
    key: key(),
  })
  const backdated = issueOf(main.id, "2027-01-15", [{ item_id: item.id, quantity: 1 }])
  expectFailure(
    await new RecordInventoryMovement(createContext(db), c).execute({
      ...movementFacts,
      ...backdated,
      key: key(),
    }),
    ConflictError,
    "inventory_on_hand_negative",
  )
  await expect(insertRaw(db, "inventory_movements", accountId, backdated)).rejects.toThrow(
    /inventory_on_hand_negative/,
  )
  await expect(
    insertRaw(
      db,
      "inventory_movements",
      accountId,
      issueOf(main.id, "2027-01-05", [{ item_id: item.id, quantity: 1 }]),
    ),
  ).rejects.toThrow(/inventory_on_hand_negative/)
  const count = await db.prepare("SELECT count(*) AS count FROM inventory_movements").first()
  expect(count).toEqual({ count: 2 })
})

test("増減の行は入出庫のtriggerのほかから書けず、入出庫と増減の行は更新も削除もできない", async () => {
  const { db, item, main, ...c } = await prepared()
  const receipt = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 5 }])
  await new RecordInventoryMovement(createContext(db), c).execute({
    ...movementFacts,
    ...receipt,
    key: key(),
  })
  await expect(
    db
      .prepare(
        "INSERT INTO inventory_entries (movement_id, line_index, kind, item_id, location_id, effective_on, quantity, unit, recorded_at) VALUES (?, 1, 'receipt', ?, ?, '2027-01-10', 100, 'piece', ?)",
      )
      .bind(receipt.id, item.id, main.id, new Date().toISOString())
      .run(),
  ).rejects.toThrow(/inventory_entry_without_movement/)
  await expect(db.prepare("UPDATE inventory_entries SET quantity = 100").run()).rejects.toThrow(
    /catalog_revision_immutable/,
  )
  await expect(db.prepare("DELETE FROM inventory_entries").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  await expect(db.prepare("DELETE FROM inventory_movements").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
})

test("単位の違い、知らない品目、閉鎖した置き場、取扱終了の品目への入庫をtriggerが拒む", async () => {
  const { db, accountId, item, main, shop, ...c } = await prepared()
  const grams = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 1 }])
  grams.lines[0] = { ...grams.lines[0]!, unit: "gram" }
  await expect(insertRaw(db, "inventory_movements", accountId, grams)).rejects.toThrow(
    /inventory_unit_mismatch/,
  )
  await expect(
    insertRaw(
      db,
      "inventory_movements",
      accountId,
      receiptOf(main.id, "2027-01-10", [{ item_id: nextId(), quantity: 1 }]),
    ),
  ).rejects.toThrow(/inventory_item_not_effective/)
  expect(
    await new RecordInventoryLocation(createContext(db), c).execute({
      ...shop,
      expected_revision: 1,
      status: "closed",
      effective_on: "2027-02-01",
      key: key(),
    }),
  ).toEqual({ id: shop.id, revision: 2 })
  await expect(
    insertRaw(
      db,
      "inventory_movements",
      accountId,
      receiptOf(shop.id, "2027-02-01", [{ item_id: item.id, quantity: 1 }]),
    ),
  ).rejects.toThrow(/inventory_location_not_active/)
  expect(
    await new RecordInventoryItem(createContext(db), c).execute({
      isOfferingRegistered: true,
      ...item,
      expected_revision: 1,
      status: "discontinued",
      effective_on: "2027-03-01",
      key: key(),
    }),
  ).toEqual({ id: item.id, revision: 2 })
  await expect(
    insertRaw(
      db,
      "inventory_movements",
      accountId,
      receiptOf(main.id, "2027-03-01", [{ item_id: item.id, quantity: 1 }]),
    ),
  ).rejects.toThrow(/inventory_item_discontinued/)
})

test("在庫が残る置き場の閉鎖と、単位を変える品目の版をtriggerが拒む", async () => {
  const { db, accountId, item, main, ...c } = await prepared()
  await new RecordInventoryMovement(createContext(db), c).execute({
    ...movementFacts,
    ...receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 1 }]),
    key: key(),
  })
  const close = {
    ...main,
    expected_revision: 1,
    status: "closed" as const,
    effective_on: "2027-02-01",
  }
  expectFailure(
    await new RecordInventoryLocation(createContext(db), c).execute({ ...close, key: key() }),
    ConflictError,
    "inventory_location_not_empty",
  )
  await expect(insertRaw(db, "inventory_location_revisions", accountId, close)).rejects.toThrow(
    /inventory_location_not_empty/,
  )
  await expect(
    insertRaw(db, "inventory_item_revisions", accountId, {
      ...item,
      expected_revision: 1,
      unit: "gram",
      effective_on: "2027-02-01",
    }),
  ).rejects.toThrow(/inventory_item_identity_fixed/)
})

test("棚卸を確定すると差異の調整を足し、数えた日までの増減を締め、訂正は新しい調整を足す", async () => {
  const { db, accountId, item, main, shop, ...c } = await prepared()
  await new RecordInventoryMovement(createContext(db), c).execute({
    ...movementFacts,
    ...receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 10 }]),
    key: key(),
  })
  const draft = stocktakeOf(main.id, "2027-01-31", [{ item_id: item.id, counted_quantity: 7 }])
  expect(
    await new RecordInventoryStocktake(createContext(db), c).execute({
      today,
      ...draft,
      key: key(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  const firstAdjustment = nextId()
  const fixed = {
    ...draft,
    expected_revision: 1,
    status: "fixed" as const,
    adjustment_id: firstAdjustment,
  }
  expect(
    await new RecordInventoryStocktake(createContext(db), c).execute({
      today,
      ...fixed,
      key: key(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(
    await new ReadInventoryOnHand(createContext(db), c).execute({
      as_of: "2027-01-31",
      location_id: main.id,
    }),
  ).toMatchObject({
    balances: [{ quantity: 7 }],
  })
  const adjustment = await c.inventoryMovementRepository.list({
    id: firstAdjustment,
    offset: 0,
    limit: 10,
  })
  expect(adjustment).toMatchObject([
    {
      kind: "adjustment",
      cause: "count_difference",
      stocktake: { id: draft.id, revision: 2 },
      lines: [{ item_id: item.id, quantity: -3 }],
    },
  ])

  const late = receiptOf(main.id, "2027-01-31", [{ item_id: item.id, quantity: 1 }])
  expectFailure(
    await new RecordInventoryMovement(createContext(db), c).execute({
      ...movementFacts,
      ...late,
      key: key(),
    }),
    ConflictError,
    "inventory_period_counted",
  )
  await expect(insertRaw(db, "inventory_movements", accountId, late)).rejects.toThrow(
    /inventory_period_counted/,
  )
  await expect(
    insertRaw(
      db,
      "inventory_movements",
      accountId,
      transferOf(shop.id, main.id, "2027-01-20", [{ item_id: item.id, quantity: 1 }]),
    ),
  ).rejects.toThrow(/inventory_period_counted|inventory_on_hand_negative/)
  expect(
    await new RecordInventoryMovement(createContext(db), c).execute({
      ...movementFacts,
      ...receiptOf(main.id, "2027-02-01", [{ item_id: item.id, quantity: 1 }]),
      key: key(),
    }),
  ).toMatchObject({ revision: 1 })

  const correction = {
    ...fixed,
    expected_revision: 2,
    adjustment_id: nextId(),
    lines: [{ item_id: item.id, counted_quantity: 8, unit: "piece" }],
    reason: "Recount",
  }
  expect(
    await new RecordInventoryStocktake(createContext(db), c).execute({
      today,
      ...correction,
      key: key(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 3,
  })
  expect(
    await new ReadInventoryOnHand(createContext(db), c).execute({
      as_of: "2027-02-01",
      location_id: main.id,
    }),
  ).toMatchObject({
    balances: [{ quantity: 9 }],
  })
  expectFailure(
    await new RecordInventoryStocktake(createContext(db), c).execute({
      today,
      ...correction,
      expected_revision: 3,
      status: "counting",
      adjustment_id: null,
      key: key(),
    }),
    ConflictError,
    "inventory_stocktake_fixed",
  )
  await expect(
    db.prepare("UPDATE inventory_stocktake_revisions SET recorded_at = ''").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
})

test("数えた数と帳簿の数が合わない確定の版と、手で足した棚卸の差異の調整をtriggerが拒む", async () => {
  const { db, accountId, item, main, ...c } = await prepared()
  await new RecordInventoryMovement(createContext(db), c).execute({
    ...movementFacts,
    ...receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 10 }]),
    key: key(),
  })
  const draft = stocktakeOf(main.id, "2027-01-31", [{ item_id: item.id, counted_quantity: 7 }])
  await new RecordInventoryStocktake(createContext(db), c).execute({ today, ...draft, key: key() })
  await expect(
    insertRaw(db, "inventory_stocktake_revisions", accountId, {
      ...draft,
      expected_revision: 1,
      status: "fixed",
      adjustment_id: nextId(),
    }),
  ).rejects.toThrow(/inventory_stocktake_unbalanced/)
  await expect(
    insertRaw(db, "inventory_movements", accountId, {
      id: nextId(),
      expected_revision: 0,
      kind: "adjustment",
      location_id: main.id,
      cause: "count_difference",
      stocktake: { id: draft.id, revision: 5 },
      effective_on: "2027-01-31",
      reason: "Manual",
      evidence: [],
      lines: [{ item_id: item.id, quantity: -3, unit: "piece" }],
    }),
  ).rejects.toThrow(/inventory_stocktake_adjustment_mismatch/)
  await expect(
    insertRaw(
      db,
      "inventory_stocktake_revisions",
      accountId,
      stocktakeOf(main.id, "2027-01-31", []),
    ),
  ).rejects.toThrow(/inventory_stocktake_duplicate/)
})

test("読んだ後に同じ組の増減が足されたら、確かめた入出庫を保存しない", async () => {
  const { db, accountId, item, main, ...c } = await prepared()
  await new RecordInventoryMovement(createContext(db), c).execute({
    ...movementFacts,
    ...receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 5 }]),
    key: key(),
  })
  const ledger = await c.inventoryEntryAdapter.readLedger({ item_id: item.id })
  const concurrent = receiptOf(main.id, "2027-01-11", [{ item_id: item.id, quantity: 1 }])
  await insertRaw(db, "inventory_movements", accountId, concurrent)
  const guard = c.inventoryEntryAdapter.requireCount({ item_id: item.id }, ledger.entries.length)
  await expect(db.batch([guard])).rejects.toThrow()
  expect(
    await db.batch([
      c.inventoryEntryAdapter.requireCount({ item_id: item.id }, ledger.entries.length + 1),
    ]),
  ).toHaveLength(1)
})

test("品目の版が決める方法で、記録した単価から移動平均法の評価を求める", async () => {
  const setup = await prepared()
  const { item, main } = setup
  const first = setup.at(new Date("2027-04-10T00:00:01.000Z"))
  const second = setup.at(new Date("2027-04-10T00:00:02.000Z"))
  await new RecordInventoryMovement(createContext(setup.db), first).execute({
    ...movementFacts,
    ...receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 10, unit_cost_yen: 100 }]),
    key: key(),
  })
  await new RecordInventoryMovement(createContext(setup.db), second).execute({
    ...movementFacts,
    ...receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 10, unit_cost_yen: 130 }]),
    key: key(),
  })
  expect(
    await new ReadInventoryValuation(createContext(setup.db), setup).execute({
      item_id: item.id,
      as_of: "2027-01-31",
      period_starts_on: null,
      opening_amount_yen: null,
    }),
  ).toMatchObject({
    method: "moving_average",
    quantity: 20,
    amount_yen: 2300,
    rule_version: "1965-04-01",
  })
})

test("品目のどれかの版が商品・サービスを指しているかを答える", async () => {
  const { db, item } = await prepared()
  const isReferenced = new IsOfferingReferencedByInventory(createContext(db))
  expect(await isReferenced.execute({ offeringId: item.offering.id })).toBe(true)
  expect(await isReferenced.execute({ offeringId: crypto.randomUUID() })).toBe(false)
})

test("置き場と品目は理由を省いて直せ、入出庫と棚卸が指さない間だけ読んだ版で消せる", async () => {
  const { db, item, main, shop, ...c } = await prepared()
  const { reason: _, ...unexplained } = { ...main, expected_revision: 1, name: "Renamed" }
  expect(
    await new RecordInventoryLocation(createContext(db), c).execute({
      ...unexplained,
      key: key(),
    }),
  ).toEqual({
    id: main.id,
    revision: 2,
  })
  const spare = itemOf()
  const { reason: __, ...silent } = spare
  expect(
    await new RecordInventoryItem(createContext(db), c).execute({
      isOfferingRegistered: true,
      ...silent,
      key: key(),
    }),
  ).toEqual({
    id: spare.id,
    revision: 1,
  })
  const receipt = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 5 }])
  await new RecordInventoryMovement(createContext(db), c).execute({
    ...movementFacts,
    ...receipt,
    key: key(),
  })
  expectFailure(
    await new DeleteInventoryLocation(createContext(db), c).execute({
      id: main.id,
      expected_revision: 2,
    }),
    ConflictError,
    "inventory_location_referenced",
  )
  expectFailure(
    await new DeleteInventoryItem(createContext(db), c).execute({
      id: item.id,
      expected_revision: 1,
      isReferenced: false,
    }),
    ConflictError,
    "inventory_item_referenced",
  )
  await expect(
    db.prepare("DELETE FROM inventory_location_revisions WHERE record_id = ?").bind(main.id).run(),
  ).rejects.toThrow(/inventory_location_referenced/)
  // 棚卸が指す置き場も消さない。
  const counted = await new RecordInventoryStocktake(createContext(db), c).execute({
    today,
    ...stocktakeOf(shop.id, "2027-01-31", [{ item_id: item.id, counted_quantity: 0 }]),
    key: key(),
  })
  expect(counted).toMatchObject({ revision: 1 })
  expectFailure(
    await new DeleteInventoryLocation(createContext(db), c).execute({
      id: shop.id,
      expected_revision: 1,
    }),
    ConflictError,
    "inventory_location_referenced",
  )
  // 何も指さない品目と置き場は消せる。
  expectFailure(
    await new DeleteInventoryItem(createContext(db), c).execute({
      id: spare.id,
      expected_revision: 2,
      isReferenced: false,
    }),
    ConflictError,
    "inventory_item_revision_conflict",
  )
  expect(
    await new DeleteInventoryItem(createContext(db), c).execute({
      id: spare.id,
      expected_revision: 1,
      isReferenced: false,
    }),
  ).toEqual({
    id: spare.id,
    deleted_revisions: 1,
  })
  expectFailure(
    await new DeleteInventoryItem(createContext(db), c).execute({
      id: spare.id,
      expected_revision: 1,
      isReferenced: false,
    }),
    NotFoundError,
    "inventory_item_not_found",
  )
  const unused = locationOf({ name: "Unused" })
  await new RecordInventoryLocation(createContext(db), c).execute({ ...unused, key: key() })
  expect(
    await new DeleteInventoryLocation(createContext(db), c).execute({
      id: unused.id,
      expected_revision: 1,
    }),
  ).toEqual({
    id: unused.id,
    deleted_revisions: 1,
  })
  const left = await db
    .prepare("SELECT count(*) AS count FROM inventory_location_revisions WHERE record_id = ?")
    .bind(unused.id)
    .first()
  expect(left).toEqual({ count: 0 })
})
