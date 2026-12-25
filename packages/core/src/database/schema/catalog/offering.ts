import { sqliteTable, text, integer, primaryKey, unique } from "drizzle-orm/sqlite-core"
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

/** 商品・サービスの版。 */
export const offeringCatalogRevisions = sqliteTable(
  "offering_catalog_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 価格表の版。金額は商品・サービスの料金が価格表を指して持つ。 */
export const priceListRevisions = sqliteTable("price_list_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
])
