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
