import { sql } from "drizzle-orm"
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  index,
  foreignKey,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

/**
 * 固定資産の版。登録の下書きと登録、訂正の申請と訂正、除却と売却の申請と記録、申請の取り下げを追記する。
 * 除却、売却、登録の取り下げの後は版を足さない。
 */
export const fixedAssetRevisions = sqliteTable(
  "fixed_asset_revisions",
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
    index("fixed_asset_equipment").on(
      sql`json_extract(${t.snapshotJson}, '$.equipment.id')`,
      t.recordId,
    ),
    index("fixed_asset_correction_equipment").on(
      sql`json_extract(${t.snapshotJson}, '$.correction.equipment.id')`,
    ),
    index("fixed_asset_status").on(sql`json_extract(${t.snapshotJson}, '$.status')`),
  ],
)

/** 期間の償却の記録。一度だけの版で、資産ごとの償却の行を持つ。 */
export const fixedAssetRunRevisions = sqliteTable(
  "fixed_asset_run_revisions",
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
    index("fixed_asset_run_month").on(sql`json_extract(${t.snapshotJson}, '$.through_month')`),
  ],
)

/**
 * 資産ごとに記録した償却。期間の償却の記録と除却の版から triggerが写し、直接は書かない。資産ごとに月が
 * 続き、重ならない。
 */
export const fixedAssetDepreciations = sqliteTable(
  "fixed_asset_depreciations",
  {
    fixedAssetRecordId: text("fixed_asset_record_id").notNull(),
    toMonth: text("to_month").notNull(),
    fromMonth: text("from_month").notNull(),
    fixedAssetRevision: integer("fixed_asset_revision").notNull(),
    source: text("source").notNull(),
    sourceRecordId: text("source_record_id").notNull(),
    sourceRevision: integer("source_revision").notNull(),
    method: text("method").notNull(),
    fiscalStartsOn: text("fiscal_starts_on").notNull(),
    fiscalEndsOn: text("fiscal_ends_on").notNull(),
    amountYen: integer("amount_yen").notNull(),
    accumulatedYen: integer("accumulated_yen").notNull(),
    fyAccumulatedBeforeYen: integer("fy_accumulated_before_yen").notNull(),
    revisedBaseYen: integer("revised_base_yen"),
    elapsedMonths: integer("elapsed_months"),
    bookAfterYen: integer("book_after_yen").notNull(),
    costYen: integer("cost_yen").notNull(),
    recordedAt: text("recorded_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.fixedAssetRecordId, t.toMonth] }),
    foreignKey({
      columns: [t.fixedAssetRecordId, t.fixedAssetRevision],
      foreignColumns: [fixedAssetRevisions.recordId, fixedAssetRevisions.revision],
    }),
    index("fixed_asset_depreciation_year").on(t.fiscalStartsOn, t.method),
  ],
)
