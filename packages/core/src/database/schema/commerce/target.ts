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

/** 営業目標の版。登録、変更、取消を追記する。取り消した目標には版を足さない。 */
export const targetRevisions = sqliteTable("target_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("target_period").on(
    sql`json_extract(${t.snapshotJson}, '$.starts_on')`,
    sql`json_extract(${t.snapshotJson}, '$.ends_on')`,
  ),
])

/** 期間の段階ごとの確度の版。定義と改定を追記する。一つの期間に一つだけ。 */
export const targetProbabilityRevisions = sqliteTable(
  "target_probability_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    uniqueIndex("target_probability_period_once")
      .on(
        sql`json_extract(${t.snapshotJson}, '$.starts_on')`,
        sql`json_extract(${t.snapshotJson}, '$.ends_on')`,
      )
      .where(sql`${t.revision} = 1`),
  ],
)

/** 見込みの写し。一度だけ記録し、版を足さない。 */
export const targetSnapshotRevisions = sqliteTable(
  "target_snapshot_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("target_snapshot_target").on(sql`json_extract(${t.snapshotJson}, '$.target_id')`),
  ],
)
