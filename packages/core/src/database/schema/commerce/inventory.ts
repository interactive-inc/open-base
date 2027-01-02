import { sql } from "drizzle-orm"
import {
  sqliteTable,
  sqliteView,
  text,
  integer,
  primaryKey,
  unique,
  index,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

const revisionColumns = () => ({
  recordId: text("record_id").notNull(),
  revision: integer("revision").notNull(),
  actorAccountId: text("actor_account_id")
    .notNull()
    .references(() => systemAccounts.id, { onDelete: "restrict" }),
  requestId: text("request_id").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  recordedAt: text("recorded_at").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
})

/** 置き場の版。名前、符号、状態を有効日とともに追記する。 */
export const inventoryLocationRevisions = sqliteTable(
  "inventory_location_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 在庫の品目の版。商品の識別子と版、単位、負の在庫の扱い、評価の方法を有効日とともに追記する。 */
export const inventoryItemRevisions = sqliteTable(
  "inventory_item_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("inventory_item_offering").on(sql`json_extract(${t.snapshotJson}, '$.offering.id')`),
  ],
)

/** 入出庫。追記だけで、誤りは逆向きの記録を足して直す。 */
export const inventoryMovements = sqliteTable("inventory_movements", revisionColumns(), (t) => [
  index("inventory_issue_order").on(sql`json_extract(${t.snapshotJson}, '$.order_id')`),
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
])

/** 置き場と日ごとの棚卸の版。 */
export const inventoryStocktakeRevisions = sqliteTable(
  "inventory_stocktake_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("inventory_stocktake_location").on(
      sql`json_extract(${t.snapshotJson}, '$.location_id')`,
      sql`json_extract(${t.snapshotJson}, '$.counted_on')`,
    ),
  ],
)

/**
 * 入出庫を品目と置き場ごとの増減に分けた行。入出庫を足したtriggerだけが書き、更新と削除を拒む。在庫の数は、ある日
 * までの行の数量の合計。
 */
export const inventoryEntries = sqliteTable(
  "inventory_entries",
  {
    movementId: text("movement_id").notNull(),
    lineIndex: integer("line_index").notNull(),
    kind: text("kind").notNull(),
    itemId: text("item_id").notNull(),
    locationId: text("location_id").notNull(),
    effectiveOn: text("effective_on").notNull(),
    quantity: integer("quantity").notNull(),
    unit: text("unit").notNull(),
    unitCostYen: integer("unit_cost_yen"),
    stocktakeId: text("stocktake_id"),
    recordedAt: text("recorded_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.movementId, t.lineIndex, t.locationId] }),
    index("inventory_entry_balance").on(t.itemId, t.locationId, t.effectiveOn),
    index("inventory_entry_location").on(t.locationId, t.effectiveOn),
  ],
)

/** 引当、指示、出荷、解除を版で残す。 */
export const inventoryDispatchRevisions = sqliteTable(
  "inventory_dispatch_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("inventory_dispatch_order").on(sql`json_extract(${t.snapshotJson}, '$.order_id')`),
    index("inventory_dispatch_stock").on(
      sql`json_extract(${t.snapshotJson}, '$.stock.item_id')`,
      sql`json_extract(${t.snapshotJson}, '$.stock.location_id')`,
    ),
  ],
)

const stockColumns = () => ({
  itemId: text("item_id").notNull(),
  locationId: text("location_id").notNull(),
  lotNumber: text("lot_number"),
  serialNumber: text("serial_number"),
  quantity: integer("quantity").notNull(),
})

export const inventoryTracedEntries = sqliteView("inventory_traced_entries", {
  ...stockColumns(),
  movementId: text("movement_id").notNull(),
  lineIndex: integer("line_index").notNull(),
  kind: text("kind").notNull(),
  effectiveOn: text("effective_on").notNull(),
  unit: text("unit").notNull(),
  unitCostYen: integer("unit_cost_yen"),
  stocktakeId: text("stocktake_id"),
  recordedAt: text("recorded_at").notNull(),
  expiresOn: text("expires_on"),
}).existing()

export const inventoryReservations = sqliteView("inventory_reservations", stockColumns()).existing()

export const inventoryStockBalances = sqliteView("inventory_stock_balances", {
  ...stockColumns(),
  unit: text("unit").notNull(),
  expiresOn: text("expires_on"),
  reserved: integer("reserved").notNull(),
}).existing()

const claimColumns = () => ({
  orderId: text("order_id").notNull(),
  recordId: text("record_id").notNull(),
  revision: integer("revision").notNull(),
  kind: text("kind").notNull(),
})
export const inventoryOrderClaims = sqliteView("inventory_order_claims", {
  ...claimColumns(),
  stock: text("stock").notNull(),
}).existing()
export const inventoryOrderLines = sqliteView("inventory_order_lines", {
  ...claimColumns(),
  quantity: integer("quantity").notNull(),
  unit: text("unit").notNull(),
  lineNumber: integer("line_number"),
  ordered: integer("ordered"),
}).existing()
