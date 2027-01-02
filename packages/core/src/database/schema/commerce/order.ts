import { sql } from "drizzle-orm"
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

export const orderCatalogRevisions = sqliteTable(
  "order_catalog_revisions",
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
    index("order_contract")
      .on(sql`json_extract(${t.snapshotJson}, '$.contract.id')`)
      .where(sql`${t.revision}=1`),
    uniqueIndex("order_quotation_once")
      .on(sql`json_extract(${t.snapshotJson}, '$.quotation_id')`)
      .where(sql`${t.revision} = 1`),
    uniqueIndex("order_decision_once")
      .on(sql`json_extract(${t.snapshotJson}, '$.application_number')`)
      .where(sql`${t.revision} = 1`),
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/**
 * 受注の最新の版の明細。版を足すたびにtriggerが入れ替え、業務のコードは書かない。`orderedAt` は最初の版を記録した時刻、
 * `amountMinor` は値引きを引いた額。
 */
export const orderLines = sqliteTable(
  "order_lines",
  {
    orderId: text("order_id").notNull(),
    lineNo: integer("line_no").notNull(),
    revision: integer("revision").notNull(),
    customerId: text("customer_id").notNull(),
    status: text("status").notNull(),
    currency: text("currency").notNull(),
    orderedAt: text("ordered_at").notNull(),
    offeringId: text("offering_id").notNull(),
    quantity: integer("quantity").notNull(),
    amountMinor: integer("amount_minor").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.lineNo] }),
    index("order_line_offering").on(t.offeringId, t.orderedAt),
  ],
)
