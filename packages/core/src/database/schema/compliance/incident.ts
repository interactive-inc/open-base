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

/** 事故の版。発見した日時と発見者、種類、影響を受けた記録の参照、人数の見込み、区分、担当者、状態を追記する。 */
export const incidentRevisions = sqliteTable("incident_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
])

/** 調査、封じ込め、復旧、再発防止の経過。追記だけで、訂正は元の記録を指す新しい記録。 */
export const incidentEntries = sqliteTable("incident_entries", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("incident_entry_incident").on(sql`json_extract(${t.snapshotJson}, '$.incident_id')`),
  uniqueIndex("incident_entry_corrects")
    .on(sql`json_extract(${t.snapshotJson}, '$.corrects_id')`)
    .where(sql`json_type(${t.snapshotJson}, '$.corrects_id') = 'text'`),
])

/** 報告の要否の判定の版。記録の識別子は事故の識別子。 */
export const incidentJudgmentRevisions = sqliteTable(
  "incident_judgment_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 報告と通知を送った記録。追記だけで、訂正は元の記録を指す新しい記録。 */
export const incidentReports = sqliteTable("incident_reports", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("incident_report_incident").on(sql`json_extract(${t.snapshotJson}, '$.incident_id')`),
  uniqueIndex("incident_report_corrects")
    .on(sql`json_extract(${t.snapshotJson}, '$.corrects_id')`)
    .where(sql`json_type(${t.snapshotJson}, '$.corrects_id') = 'text'`),
])
