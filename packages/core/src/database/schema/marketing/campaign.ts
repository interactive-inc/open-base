import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** キャンペーンの版。索引は、下に置いたキャンペーンを親から引くために持つ。 */
export const campaignRevisions = sqliteTable(
  "campaign_revisions",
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
    index("campaign_parent")
      .on(sql`json_extract(${t.snapshotJson}, '$.parent_id')`)
      .where(sql`json_extract(${t.snapshotJson}, '$.parent_id') IS NOT NULL`),
  ],
)
