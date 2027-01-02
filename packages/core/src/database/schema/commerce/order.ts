import { sql } from "drizzle-orm"
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  uniqueIndex,
  index,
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
