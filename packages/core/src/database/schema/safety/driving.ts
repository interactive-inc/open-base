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

/** 安全運転管理者と副安全運転管理者の選任の版。従業員はCompanyの従業員の識別子で指す。 */
export const drivingManagerRevisions = sqliteTable(
  "driving_manager_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("driving_manager_employee").on(sql`json_extract(${t.snapshotJson}, '$.employee_id')`),
  ],
)

/** アルコール検知器の版。 */
export const drivingDetectorRevisions = sqliteTable(
  "driving_detector_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 検知器の点検と手入れの版。 */
export const drivingDetectorMaintenanceRevisions = sqliteTable(
  "driving_detector_maintenance_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("driving_detector_maintenance_detector").on(
      sql`json_extract(${t.snapshotJson}, '$.detector_id')`,
    ),
  ],
)

/** 運転の前と後の酒気帯びの有無の確認の版。1年保存する。 */
export const drivingAlcoholCheckRevisions = sqliteTable(
  "driving_alcohol_check_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("driving_alcohol_check_driver").on(
      sql`json_extract(${t.snapshotJson}, '$.driver_employee_id')`,
    ),
  ],
)

/** 運転の日誌の版。 */
export const drivingLogRevisions = sqliteTable("driving_log_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("driving_log_vehicle").on(sql`json_extract(${t.snapshotJson}, '$.vehicle_id')`),
])

/** 運行計画と交代運転者、点呼、安全教育の版。 */
export const drivingActivityRevisions = sqliteTable(
  "driving_activity_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("driving_activity_vehicle").on(sql`json_extract(${t.snapshotJson}, '$.vehicle_id')`),
    index("driving_activity_driver").on(
      sql`json_extract(${t.snapshotJson}, '$.driver_employee_id')`,
    ),
  ],
)
