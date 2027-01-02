import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

export const purchaseCatalogRevisions = sqliteTable(
  "purchase_catalog_revisions",
  {
    recordId: text("record_id").notNull(),
    revision: integer("revision").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    recordedAt: text("recorded_at").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("purchase_contract_orders").on(
      sql`json_extract(${t.snapshotJson}, '$.contract.id')`,
      sql`json_extract(${t.snapshotJson}, '$.notice.ordered_on')`,
      t.recordId,
    ),
    index("purchase_payment_deadline").on(
      sql`json_extract(${t.snapshotJson}, '$.payment_deadline_on')`,
    ),
  ],
)

/**
 * 購買の最新の版の明細。版を足すたびにtriggerが入れ替え、業務のコードは書かない。`receivedQuantity` は不合格を除いて
 * 受け取った数量、`acceptedQuantity` は検査に合格した数量。
 */
export const purchaseLines = sqliteTable(
  "purchase_lines",
  {
    purchaseId: text("purchase_id").notNull(),
    lineNo: integer("line_no").notNull(),
    revision: integer("revision").notNull(),
    counterpartyId: text("counterparty_id").notNull(),
    status: text("status").notNull(),
    currency: text("currency").notNull(),
    orderedOn: text("ordered_on"),
    projectId: text("project_id"),
    organizationId: text("organization_id"),
    itemId: text("item_id"),
    quantity: integer("quantity").notNull(),
    unitMinor: integer("unit_minor").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    receivedQuantity: integer("received_quantity").notNull(),
    acceptedQuantity: integer("accepted_quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.purchaseId, t.lineNo] }),
    index("purchase_line_project")
      .on(t.projectId)
      .where(sql`${t.projectId} IS NOT NULL`),
    index("purchase_line_item")
      .on(t.itemId)
      .where(sql`${t.itemId} IS NOT NULL`),
  ],
)
