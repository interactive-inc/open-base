import { sql } from "drizzle-orm"
import { index, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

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

/**
 * 商談の版。顧客、段階、担当の従業員、担当の部署、リード、キャンペーン、取り消しの索引は、それぞれで絞る一覧に使う。段階、リード、
 * キャンペーンの索引は、それらを消す前の確かめにも使う。
 */
export const opportunityCatalogRevisions = sqliteTable(
  "opportunity_catalog_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("opportunity_customer").on(
      sql`json_extract(${t.snapshotJson}, '$.customer_id')`,
      t.recordId,
    ),
    index("opportunity_stage").on(sql`json_extract(${t.snapshotJson}, '$.stage_id')`, t.recordId),
    index("opportunity_owner").on(
      sql`json_extract(${t.snapshotJson}, '$.owner_employee_id')`,
      t.recordId,
    ),
    index("opportunity_organization_unit").on(
      sql`json_extract(${t.snapshotJson}, '$.organization_unit_id')`,
      t.recordId,
    ),
    index("opportunity_close_on").on(sql`json_extract(${t.snapshotJson}, '$.close_on')`),
    index("opportunity_lead")
      .on(sql`json_extract(${t.snapshotJson}, '$.lead_id')`)
      .where(sql`json_extract(${t.snapshotJson}, '$.lead_id') IS NOT NULL`),
    index("opportunity_campaign")
      .on(sql`json_extract(${t.snapshotJson}, '$.campaign_id')`)
      .where(sql`json_extract(${t.snapshotJson}, '$.campaign_id') IS NOT NULL`),
    index("opportunity_cancelled")
      .on(t.recordId)
      .where(sql`json_extract(${t.snapshotJson}, '$.status') = 'cancelled'`),
  ],
)

/** 本人だけの集計条件と、ダッシュボードでの位置。 */
export const opportunityReportRevisions = sqliteTable(
  "opportunity_report_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("opportunity_reports_owner").on(t.actorAccountId, t.recordId, t.revision),
  ],
)
