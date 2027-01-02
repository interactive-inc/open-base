import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

/** 自社の口座の版。 */
export const cashAccountRevisions = sqliteTable(
  "cash_account_revisions",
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
  ],
)

/** 確かめた残高の版。索引は、口座と日から引くために持つ。 */
export const cashBalanceRevisions = sqliteTable(
  "cash_balance_revisions",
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
    index("cash_balance_account_day").on(
      sql`json_extract(${t.snapshotJson}, '$.account_id')`,
      sql`json_extract(${t.snapshotJson}, '$.balance_on')`,
    ),
  ],
)

/** 入出金の版。索引は、口座と日、払った支払依頼から引くために持つ。 */
export const cashMovementRevisions = sqliteTable(
  "cash_movement_revisions",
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
    index("cash_movement_account_day").on(
      sql`json_extract(${t.snapshotJson}, '$.account_id')`,
      sql`json_extract(${t.snapshotJson}, '$.moved_on')`,
    ),
    index("cash_movement_payment_request").on(
      sql`json_extract(${t.snapshotJson}, '$.payment_request_id')`,
    ),
  ],
)
