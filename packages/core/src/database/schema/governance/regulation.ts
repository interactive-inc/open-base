import { sql } from "drizzle-orm"
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  index,
  foreignKey,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/**
 * 規程と協定の版。下書き、承認を受けた確定、一度も確定していない規程の取消を追記する。確定の版は変えず、改定は
 * 新しい下書きと確定の版を足す。
 */
export const regulationRevisions = sqliteTable(
  "regulation_revisions",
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
    index("regulation_status").on(sql`json_extract(${t.snapshotJson}, '$.status')`),
  ],
)

/** 規程の手続きの記録。周知、届出、意見の聴取、更新の担当者に知らせたこと、誤った記録の取消を追記する。 */
export const regulationEvents = sqliteTable(
  "regulation_events",
  {
    id: text("id").primaryKey(),
    regulationId: text("regulation_id").notNull(),
    revision: integer("revision").notNull(),
    kind: text("kind").notNull(),
    occurredOn: text("occurred_on").notNull(),
    method: text("method"),
    targetEmployeeIdsJson: text("target_employee_ids_json"),
    documentJson: text("document_json"),
    note: text("note"),
    employeeId: text("employee_id"),
    retractsId: text("retracts_id").references((): AnySQLiteColumn => regulationEvents.id, {
      onDelete: "restrict",
    }),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    recordedAt: text("recorded_at").notNull(),
  },
  (t) => [
    unique().on(t.actorAccountId, t.idempotencyKey),
    unique().on(t.retractsId),
    index("regulation_event_regulation").on(t.regulationId, t.revision),
    foreignKey({
      columns: [t.regulationId, t.revision],
      foreignColumns: [regulationRevisions.recordId, regulationRevisions.revision],
    }),
  ],
)

/** 従業員が確定の版を確認した記録。追記だけで、同じ人が同じ版を二度は記録しない。 */
export const regulationAcknowledgments = sqliteTable(
  "regulation_acknowledgments",
  {
    regulationId: text("regulation_id").notNull(),
    revision: integer("revision").notNull(),
    employeeId: text("employee_id").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    acknowledgedAt: text("acknowledged_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.regulationId, t.revision, t.employeeId] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    foreignKey({
      columns: [t.regulationId, t.revision],
      foreignColumns: [regulationRevisions.recordId, regulationRevisions.revision],
    }),
  ],
)
