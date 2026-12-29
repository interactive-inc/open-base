import { sql } from "drizzle-orm"
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** 通知の本文。受信者ごとの既読と非表示は配信が持ち、書いた後は書き換えも削除もしない。 */
export const systemNotificationMessages = sqliteTable(
  "system_notification_messages",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    sourceType: text("source_type"),
    sourceId: text("source_id"),
    actionType: text("action_type"),
    actionId: text("action_id"),
    priority: text("priority", { enum: ["low", "normal", "high", "critical"] })
      .notNull()
      .default("normal"),
    /** 送り主。人が送った通知だけが持つ。 */
    senderAccountId: text("sender_account_id").references(() => systemAccounts.id, {
      onDelete: "restrict",
    }),
    /** 送った時点の送り主の名前。後から書き換えない。 */
    senderLabel: text("sender_label"),
    dedupeKey: text("dedupe_key"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("system_notification_messages_source_idx").on(table.sourceType, table.sourceId),
    index("system_notification_messages_priority_idx").on(table.priority, table.createdAt),
    uniqueIndex("system_notification_messages_dedupe_key_uniq").on(table.dedupeKey),
    check("system_notification_messages_id_length", sql`length(${table.id}) BETWEEN 1 AND 255`),
    check("system_notification_messages_kind_length", sql`length(${table.kind}) BETWEEN 3 AND 100`),
    check(
      "system_notification_messages_title_length",
      sql`length(${table.title}) BETWEEN 1 AND 200`,
    ),
    check(
      "system_notification_messages_body_length",
      sql`${table.body} IS NULL OR length(${table.body}) BETWEEN 1 AND 20000`,
    ),
    check(
      "system_notification_messages_sender_label_length",
      sql`${table.senderLabel} IS NULL OR length(${table.senderLabel}) BETWEEN 1 AND 512`,
    ),
    check(
      "system_notification_messages_priority",
      sql`${table.priority} IN ('low', 'normal', 'high', 'critical')`,
    ),
    check(
      "system_notification_messages_source_pair",
      sql`(${table.sourceType} IS NULL AND ${table.sourceId} IS NULL) OR (
        ${table.sourceType} IS NOT NULL AND ${table.sourceId} IS NOT NULL
        AND length(${table.sourceType}) BETWEEN 3 AND 100
        AND length(${table.sourceId}) BETWEEN 1 AND 512
      )`,
    ),
    check(
      "system_notification_messages_action_pair",
      sql`(${table.actionType} IS NULL AND ${table.actionId} IS NULL) OR (
        ${table.actionType} IS NOT NULL AND ${table.actionId} IS NOT NULL
        AND length(${table.actionType}) BETWEEN 3 AND 100
        AND length(${table.actionId}) BETWEEN 1 AND 512
      )`,
    ),
  ],
)
/** 業務語彙を解釈せず、通知の開示範囲を外部resource識別子へ結び付ける1:1 scope。 */
export const systemNotificationResourceScopes = sqliteTable(
  "system_notification_resource_scopes",
  {
    messageId: text("message_id")
      .primaryKey()
      .references(() => systemNotificationMessages.id, { onDelete: "cascade" }),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id").notNull(),
  },
  (table) => [
    index("system_notification_resource_scopes_resource_idx").on(
      table.resourceType,
      table.resourceId,
      table.messageId,
    ),
    check(
      "system_notification_resource_scopes_type_length",
      sql`length(${table.resourceType}) BETWEEN 3 AND 100`,
    ),
    check(
      "system_notification_resource_scopes_id_length",
      sql`length(${table.resourceId}) BETWEEN 1 AND 512`,
    ),
  ],
)
/** concrete AccountEntity宛てのdeliveryと単調なread receipt。 */
export const systemNotificationDeliveries = sqliteTable(
  "system_notification_deliveries",
  {
    id: text("id").primaryKey(),
    messageId: text("message_id")
      .notNull()
      .references(() => systemNotificationMessages.id, { onDelete: "restrict" }),
    recipientAccountId: text("recipient_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    deliveredAt: integer("delivered_at", { mode: "timestamp_ms" }).notNull(),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
    dismissedAt: integer("dismissed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    uniqueIndex("system_notification_deliveries_message_account_uniq").on(
      table.messageId,
      table.recipientAccountId,
    ),
    index("system_notification_deliveries_account_idx").on(
      table.recipientAccountId,
      table.deliveredAt,
      table.id,
    ),
    index("system_notification_deliveries_email_idx")
      .on(table.deliveredAt, table.id)
      .where(sql`${table.readAt} IS NULL AND ${table.dismissedAt} IS NULL`),
    index("system_notification_deliveries_unread_idx")
      .on(table.recipientAccountId, table.deliveredAt)
      .where(sql`${table.readAt} IS NULL AND ${table.dismissedAt} IS NULL`),
    check("system_notification_deliveries_id_length", sql`length(${table.id}) BETWEEN 1 AND 255`),
    check(
      "system_notification_deliveries_read_chronology",
      sql`${table.readAt} IS NULL OR ${table.readAt} >= ${table.deliveredAt}`,
    ),
    check(
      "system_notification_deliveries_dismiss_chronology",
      sql`${table.dismissedAt} IS NULL OR ${table.dismissedAt} >= ${table.deliveredAt}`,
    ),
  ],
)

export const systemNotificationEmails = sqliteTable(
  "system_notification_emails",
  {
    deliveryId: text("delivery_id")
      .primaryKey()
      .references(() => systemNotificationDeliveries.id, { onDelete: "restrict" }),
    claimedAt: integer("claimed_at", { mode: "timestamp_ms" }).notNull(),
    state: text("state", { enum: ["sending", "accepted", "unknown"] }).notNull(),
  },
  (table) => [
    check(
      "system_notification_email_state",
      sql`${table.state} IN ('sending','accepted','unknown')`,
    ),
  ],
)
