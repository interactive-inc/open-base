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

/** 会社と組織の目標の版。登録、変更、閉じる、取り消すを追記する。閉じた目標と取り消した目標には版を足さない。 */
export const objectiveRevisions = sqliteTable("objective_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("objective_organization").on(sql`json_extract(${t.snapshotJson}, '$.organization_id')`),
  index("objective_parent").on(sql`json_extract(${t.snapshotJson}, '$.parent.id')`),
])

/** 指標の定義と目標値の版。定義、改定、廃止を追記する。目標が有効なときだけ足せる。 */
export const objectiveIndicatorRevisions = sqliteTable(
  "objective_indicator_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("objective_indicator_objective").on(
      sql`json_extract(${t.snapshotJson}, '$.objective_id')`,
    ),
  ],
)

/** 実績値の版。記録、訂正、取消を追記する。記録した時点の指標の版を固定する。 */
export const objectiveMeasurementRevisions = sqliteTable(
  "objective_measurement_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("objective_measurement_indicator").on(
      sql`json_extract(${t.snapshotJson}, '$.indicator_id')`,
      t.revision,
    ),
    index("objective_measurement_objective").on(
      sql`json_extract(${t.snapshotJson}, '$.objective_id')`,
    ),
  ],
)
