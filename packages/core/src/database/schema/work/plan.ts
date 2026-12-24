import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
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

/**
 * 案件の工程と節目の版。登録、変更、取消を追記する。案件、親、種類、段は変えず、依存の循環と取り消した工程への版の追記は
 * trigger が拒否する。
 */
export const planPhaseRevisions = sqliteTable("plan_phase_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("plan_phase_project").on(sql`json_extract(${t.snapshotJson}, '$.project_id')`),
  index("plan_phase_parent").on(sql`json_extract(${t.snapshotJson}, '$.parent_id')`),
])

/** 担当者の日々の作業報告の版。記録、訂正、取消を追記する。工程、報告の日、報告した人は変えない。 */
export const planReportRevisions = sqliteTable("plan_report_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("plan_report_day").on(
    sql`json_extract(${t.snapshotJson}, '$.phase_id')`,
    sql`json_extract(${t.snapshotJson}, '$.reporter_id')`,
    sql`json_extract(${t.snapshotJson}, '$.reported_on')`,
  ),
  index("plan_report_project").on(sql`json_extract(${t.snapshotJson}, '$.project_id')`),
])
