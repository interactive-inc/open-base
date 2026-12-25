import { sql } from "drizzle-orm"
import { index, sqliteTable, text, integer, primaryKey, unique } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/**
 * 見積の版。商談の索引は、商談で絞る一覧と、商談を消す前の確かめに使う。番号の索引は、番号で引く一覧と、別の見積と番号が
 * 重ならないことの確かめに使う。
 */
export const quotationCatalogRevisions = sqliteTable(
  "quotation_catalog_revisions",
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
    index("quotation_opportunity").on(
      sql`json_extract(${t.snapshotJson}, '$.opportunity_id')`,
      t.recordId,
    ),
    index("quotation_number").on(sql`json_extract(${t.snapshotJson}, '$.number')`, t.recordId),
  ],
)
