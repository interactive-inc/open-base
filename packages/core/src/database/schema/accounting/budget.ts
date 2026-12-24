import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** 予算の版。下書き、承認を受けた確定、確定していない予算の取消を追記する。取り消した予算には版を足さない。 */
export const budgetRevisions = sqliteTable(
  "budget_revisions",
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
    index("budget_fiscal_year").on(
      sql`json_extract(${t.snapshotJson}, '$.fiscal_year.starts_month')`,
      sql`json_extract(${t.snapshotJson}, '$.fiscal_year.ends_month')`,
    ),
  ],
)
