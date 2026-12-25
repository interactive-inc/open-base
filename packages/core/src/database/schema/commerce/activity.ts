import { sql } from "drizzle-orm"
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { employees } from "@open-base/core/database/schema/company/revision/today"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** 活動の今の形。直した履歴は持たず、`revision` は同時に直したことに気づくための番号。 */
export const activityRecords = sqliteTable(
  "activity_records",
  {
    id: text("id").primaryKey(),
    revision: integer("revision").notNull(),
    name: text("name").notNull(),
    channel: text("channel").notNull(),
    status: text("status").notNull(),
    outcome: text("outcome"),
    ownerEmployeeId: text("owner_employee_id").references(() => employees.id, {
      onDelete: "restrict",
    }),
    activityOn: text("activity_on").notNull(),
    startsAt: text("starts_at"),
    endsAt: text("ends_at"),
    location: text("location"),
    createdByAccountId: text("created_by_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    createdAt: text("created_at").notNull(),
    updatedByAccountId: text("updated_by_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    updatedAt: text("updated_at").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    /** 長い本文を読み飛ばせるよう、最後の列に置く。 */
    notes: text("notes").notNull(),
  },
  (t) => [
    index("activity_records_day").on(
      t.activityOn,
      t.ownerEmployeeId,
      t.channel,
      t.status,
      t.outcome,
    ),
    index("activity_records_planned")
      .on(t.activityOn, t.ownerEmployeeId)
      .where(sql`${t.status} = 'planned'`),
  ],
)

/** 活動が指す記録。活動の日と状態を写し、記録ごとの活動を日の順に索引だけで読む。 */
export const activityReferences = sqliteTable(
  "activity_references",
  {
    type: text("type").notNull(),
    recordId: text("record_id").notNull(),
    activityId: text("activity_id")
      .notNull()
      .references(() => activityRecords.id, { onDelete: "cascade" }),
    activityOn: text("activity_on").notNull(),
    status: text("status").notNull(),
    /** 並び。0が主な相手。 */
    position: integer("position").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.type, t.recordId, t.activityOn, t.activityId] }),
    index("activity_references_activity").on(t.activityId),
  ],
)
