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

/** 請求の予定の版。同じ元の記録の予定を一つにする索引は、元の記録から予定を引くのにも使う。 */
export const billingPlanRevisions = sqliteTable(
  "billing_plan_revisions",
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
    uniqueIndex("billing_plan_basis_once")
      .on(
        sql`json_extract(${t.snapshotJson}, '$.basis.id')`,
        sql`json_extract(${t.snapshotJson}, '$.basis.type')`,
      )
      .where(sql`${t.revision} = 1`),
    index("billing_plan_counterparty").on(
      sql`json_extract(${t.snapshotJson}, '$.counterparty.id')`,
    ),
  ],
)
