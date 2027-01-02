import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

/** 給与の結果の版。索引は、従業員と支給日から引くために持つ。 */
export const payrollResultRevisions = sqliteTable(
  "payroll_result_revisions",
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
    index("payroll_result_employee").on(sql`json_extract(${t.snapshotJson}, '$.employee_id')`),
    index("payroll_result_paid_on").on(sql`json_extract(${t.snapshotJson}, '$.paid_on')`),
  ],
)
