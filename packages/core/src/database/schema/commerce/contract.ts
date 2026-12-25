import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** 契約の版。状態、担当の従業員、更新か終了の判断が要る日の索引は、それぞれで絞る一覧に使う。 */
export const contractCatalogRevisions = sqliteTable(
  "contract_catalog_revisions",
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
    index("contract_deadline").on(sql`json_extract(${t.snapshotJson}, '$.deadline_on')`),
    index("contract_status").on(sql`json_extract(${t.snapshotJson}, '$.status')`, t.recordId),
    index("contract_owner").on(
      sql`json_extract(${t.snapshotJson}, '$.owner_employee_id')`,
      t.recordId,
    ),
  ],
)
