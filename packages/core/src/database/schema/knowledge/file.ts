import { sql } from "drizzle-orm"
import { index, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import { catalogHeadTable } from "@open-base/core/lib/d1/catalog-head-table"

/** 業務の記録に付けるファイルの版。題名と、結んだ添付を追記する。 */
export const fileRevisions = sqliteTable(
  "file_revisions",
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
    index("file_revisions_folder")
      .on(sql`json_extract(${t.snapshotJson}, '$.folder')`, t.recordId, t.revision)
      .where(sql`json_extract(${t.snapshotJson}, '$.folder') IS NOT NULL`),
    index("file_revisions_restricted")
      .on(t.recordId, t.revision)
      .where(sql`json_extract(${t.snapshotJson}, '$.visibility') = 'all'`),
  ],
)

/** ファイルごとの最新の版。版を足すと trigger が一つ進め、ファイルを消すと trigger が消す。版は戻らない。 */
export const fileHeads = catalogHeadTable("file_heads", fileRevisions)

/** ファイルが付いている記録と、付けた人と時刻。種類は、どれを受け付けるかを入口が決めるので、文字の形だけを確かめる。 */
export const fileLinks = sqliteTable(
  "file_links",
  {
    type: text("type").notNull(),
    recordId: text("record_id").notNull(),
    fileId: text("file_id")
      .notNull()
      .references(() => fileHeads.recordId),
    linkedByAccountId: text("linked_by_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    linkedAt: text("linked_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.type, t.recordId, t.fileId] }),
    index("file_links_recent").on(t.type, t.recordId, t.linkedAt, t.fileId),
    index("file_links_file").on(t.fileId),
  ],
)
