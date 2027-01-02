import { sql } from "drizzle-orm"
import { index, sqliteTable, text, integer, primaryKey, unique } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

export const leaveCatalogRevisions = sqliteTable(
  "leave_catalog_revisions",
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
    index("leave_deductions")
      .on(
        sql`json_extract(${t.snapshotJson}, '$.command.deduction.grant_id')`,
        t.recordId,
        t.revision,
      )
      .where(sql`json_extract(${t.snapshotJson}, '$.command.deduction.grant_id') IS NOT NULL`),
  ],
)

export const leaveGrantRevisions = sqliteTable(
  "leave_grant_revisions",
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
    index("leave_grant_employee").on(
      sql`json_extract(${t.snapshotJson}, '$.employee_id')`,
      t.recordId,
      t.revision,
    ),
  ],
)
