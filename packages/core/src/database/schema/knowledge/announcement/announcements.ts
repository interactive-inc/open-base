import { sql } from "drizzle-orm"
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  index,
  foreignKey,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-core"

/**
 * 社内告知の版。下書き、掲載、訂正、取り下げを追記する。掲載した版の対象者と確認の要否は後の版でも変えない。
 */
export const announcementRevisions = sqliteTable(
  "announcement_revisions",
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
    index("announcement_ends_on").on(sql`json_extract(${t.snapshotJson}, '$.ends_on')`),
  ],
)

/** 対象者が本文の版を確認した記録。追記だけで、同じ人が同じ版を二度は記録しない。 */
export const announcementAcknowledgments = sqliteTable(
  "announcement_acknowledgments",
  {
    announcementId: text("announcement_id").notNull(),
    contentRevision: integer("content_revision").notNull(),
    employeeId: text("employee_id").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    acknowledgedAt: text("acknowledged_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.announcementId, t.contentRevision, t.employeeId] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    foreignKey({
      columns: [t.announcementId, t.contentRevision],
      foreignColumns: [announcementRevisions.recordId, announcementRevisions.revision],
    }),
  ],
)

/** 未確認の人に知らせた記録。知らせた相手と理由を残す。 */
export const announcementReminders = sqliteTable(
  "announcement_reminders",
  {
    id: text("id").primaryKey(),
    announcementId: text("announcement_id").notNull(),
    contentRevision: integer("content_revision").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    sentAt: text("sent_at").notNull(),
    reason: text("reason").notNull(),
    recipientsJson: text("recipients_json").notNull(),
  },
  (t) => [
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("announcement_reminder_announcement").on(t.announcementId),
    foreignKey({
      columns: [t.announcementId, t.contentRevision],
      foreignColumns: [announcementRevisions.recordId, announcementRevisions.revision],
    }),
  ],
)
