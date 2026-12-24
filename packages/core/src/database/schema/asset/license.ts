import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** ソフトウェアの契約の版。登録、変更、終了を追記する。席数は回収していない割当の数を下回らない。 */
export const licenseRevisions = sqliteTable(
  "license_revisions",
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
    index("license_renews_on").on(sql`json_extract(${t.snapshotJson}, '$.renews_on')`),
  ],
)

/** 従業員への割当の版。版1が割当、版2が回収。契約の席数を超える割当はtriggerが拒否する。 */
export const licenseAssignmentRevisions = sqliteTable(
  "license_assignment_revisions",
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
    index("license_assignment_license").on(
      sql`json_extract(${t.snapshotJson}, '$.license_id')`,
      t.revision,
    ),
    index("license_assignment_employee").on(
      sql`json_extract(${t.snapshotJson}, '$.employee_id')`,
      t.revision,
    ),
  ],
)
