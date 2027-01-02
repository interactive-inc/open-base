import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

/**
 * 署名の記録の版。外の書類の索引は、ID で引く一覧と、別の記録が同じ書類を持たないことの確かめに使う。指す先の索引は、商談や
 * 契約から引く一覧と、署名が済んだかの確かめ、商談を消す前の確かめに使う。期限の索引は、署名を待つ記録を期限の順に読む一覧に使う。
 */
export const signatureRevisions = sqliteTable(
  "signature_revisions",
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
    index("signature_external_document").on(
      sql`json_extract(${t.snapshotJson}, '$.external_document.id')`,
      t.recordId,
    ),
    index("signature_subject").on(sql`json_extract(${t.snapshotJson}, '$.subject.id')`),
    index("signature_transaction_date").on(
      sql`json_extract(${t.snapshotJson}, '$.transaction.on')`,
      t.recordId,
    ),
    index("signature_transaction_amount").on(
      sql`json_extract(${t.snapshotJson}, '$.transaction.currency')`,
      sql`json_extract(${t.snapshotJson}, '$.transaction.amount_minor')`,
      t.recordId,
    ),
    index("signature_transaction_party").on(
      sql`lower(json_extract(${t.snapshotJson}, '$.transaction.counterparty_name'))`,
      t.recordId,
    ),
    index("signature_expiry")
      .on(sql`json_extract(${t.snapshotJson}, '$.expires_on')`, t.recordId)
      .where(sql`json_extract(${t.snapshotJson}, '$.status') IN ('prepared', 'sent')`),
  ],
)
