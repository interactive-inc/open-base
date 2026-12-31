import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** 支払依頼の版。取引先の索引は、同じ購買を指す依頼を探すのにも使う。 */
export const paymentRequestRevisions = sqliteTable(
  "payment_request_revisions",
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
    index("payment_request_due").on(sql`json_extract(${t.snapshotJson}, '$.due_on')`),
    index("payment_request_last_due").on(
      sql`coalesce(json_extract(${t.snapshotJson}, '$.installments[#-1].due_on'),json_extract(${t.snapshotJson}, '$.due_on'))`,
    ),
    index("payment_request_counterparty").on(
      sql`json_extract(${t.snapshotJson}, '$.payee.counterparty.id')`,
    ),
    index("payment_request_bank_account").on(
      sql`json_extract(${t.snapshotJson}, '$.bank_account.id')`,
    ),
  ],
)
