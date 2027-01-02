import { sql } from "drizzle-orm"
import { index, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"
import { catalogHeadTable } from "@open-base/core/lib/d1/catalog-head-table"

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

/** 使う人の報告の版。題、本文、報告した人は最初の版から変えず、種類、状態、ラベルを追記する。 */
export const feedbackRevisions = sqliteTable("feedback_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("feedback_reporter").on(sql`json_extract(${t.snapshotJson}, '$.reporter_account_id')`),
])

/** 報告ごとの最新の版。版を足すと trigger が一つ進め、報告を消すと trigger が消す。 */
export const feedbackHeads = catalogHeadTable("feedback_heads", feedbackRevisions)

/** 報告への返信。一件ずつ追記し、版を足さない。 */
export const feedbackReplies = sqliteTable("feedback_replies", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("feedback_reply_feedback").on(
    sql`json_extract(${t.snapshotJson}, '$.feedback_id')`,
    t.recordedAt,
  ),
])

/** 報告を分けるラベルの版。報告は識別子で指し、消したラベルは読むときに除く。 */
export const feedbackLabelRevisions = sqliteTable(
  "feedback_label_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** ラベルごとの最新の版。 */
export const feedbackLabelHeads = catalogHeadTable("feedback_label_heads", feedbackLabelRevisions)
