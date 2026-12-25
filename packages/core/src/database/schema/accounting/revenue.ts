import { sql } from "drizzle-orm"
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** 売上の計上の版。同じ元の記録の計上を一つにする索引は、元の記録から計上を引くのにも使う。 */
export const revenueScheduleRevisions = sqliteTable(
  "revenue_schedule_revisions",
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
    uniqueIndex("revenue_schedule_basis_once")
      .on(
        sql`json_extract(${t.snapshotJson}, '$.basis.id')`,
        sql`json_extract(${t.snapshotJson}, '$.basis.type')`,
        sql`coalesce(json_extract(${t.snapshotJson}, '$.basis.line_number'), 0)`,
      )
      .where(sql`${t.revision} = 1`),
    index("revenue_schedule_counterparty").on(
      sql`json_extract(${t.snapshotJson}, '$.counterparty.id')`,
    ),
  ],
)
