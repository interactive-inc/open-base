import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { employees } from "@open-base/core/database/schema/company/revision/today"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** キャンペーンの版。索引は、下に置いたキャンペーンを親から引くために持つ。 */
export const campaignRevisions = sqliteTable(
  "campaign_revisions",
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
    index("campaign_parent")
      .on(sql`json_extract(${t.snapshotJson}, '$.parent_id')`)
      .where(sql`json_extract(${t.snapshotJson}, '$.parent_id') IS NOT NULL`),
  ],
)

/**
 * キャンペーンの名簿の今の形。一人の相手は、一つのキャンペーンに一度だけ入る。直した履歴は持たず、`revision` は同時に
 * 直したことに気づくための番号。
 */
export const campaignMembers = sqliteTable(
  "campaign_members",
  {
    /** 相手の種類。`lead` か `person`。 */
    type: text("type").notNull(),
    recordId: text("record_id").notNull(),
    campaignId: text("campaign_id").notNull(),
    revision: integer("revision").notNull(),
    status: text("status").notNull(),
    respondedOn: text("responded_on"),
    assigneeEmployeeId: text("assignee_employee_id").references(() => employees.id, {
      onDelete: "restrict",
    }),
    createdByAccountId: text("created_by_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    createdAt: text("created_at").notNull(),
    updatedByAccountId: text("updated_by_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    updatedAt: text("updated_at").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.type, t.recordId, t.campaignId] }),
    index("campaign_members_campaign").on(t.campaignId, t.status, t.recordId, t.respondedOn),
  ],
)
