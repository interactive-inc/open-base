import { sql } from "drizzle-orm"
import { index, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"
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

/** 会社が決める商談の段階の版。 */
export const opportunityStageRevisions = sqliteTable(
  "opportunity_stage_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 商談の版。段階の索引は、段階で絞る一覧と、段階を消す前の確かめに使う。 */
export const opportunityCatalogRevisions = sqliteTable(
  "opportunity_catalog_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("opportunity_stage").on(sql`json_extract(${t.snapshotJson}, '$.stage_id')`, t.recordId),
    index("opportunity_close_on").on(sql`json_extract(${t.snapshotJson}, '$.close_on')`),
  ],
)
