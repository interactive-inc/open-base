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
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

const revisionColumns = () => ({
  recordId: text("record_id").notNull(),
  revision: integer("revision").notNull(),
  actorAccountId: text("actor_account_id")
    .notNull()
    .references(() => systemAccounts.id, { onDelete: "restrict" }),
  requestId: text("request_id").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  recordedAt: text("recorded_at").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
})

/**
 * 請求書と返還の請求書の版。下書きの訂正、交付、取消を追記し、交付した版の内容は変えない。番号の索引は、会社が付けた
 * 番号で引く一覧と、別の請求書と番号が重ならないことの確かめに使う。
 */
export const invoiceRevisions = sqliteTable("invoice_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("invoice_counterparty").on(sql`json_extract(${t.snapshotJson}, '$.counterparty.id')`),
  index("invoice_original").on(sql`json_extract(${t.snapshotJson}, '$.original.invoice_id')`),
  index("invoice_basis").on(sql`json_extract(${t.snapshotJson}, '$.basis.order_id')`),
  index("invoice_contract").on(
    sql`json_extract(${t.snapshotJson}, '$.basis.contract_id')`,
    t.recordId,
  ),
  index("invoice_number").on(sql`json_extract(${t.snapshotJson}, '$.number')`, t.recordId),
])

/** 交付した請求書。交付の版を追記したときにtriggerが作り、番号を交付の順に振る。 */
export const invoiceIssues = sqliteTable(
  "invoice_issues",
  {
    invoiceId: text("invoice_id").primaryKey(),
    revision: integer("revision").notNull(),
    number: integer("number").notNull().unique(),
    kind: text("kind").notNull(),
    counterpartyId: text("counterparty_id").notNull(),
    originalInvoiceId: text("original_invoice_id"),
    issuedOn: text("issued_on").notNull(),
    dueOn: text("due_on"),
    totalMinor: integer("total_minor").notNull(),
    issuedAt: text("issued_at").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.invoiceId, t.revision],
      foreignColumns: [invoiceRevisions.recordId, invoiceRevisions.revision],
    }),
    index("invoice_issue_counterparty").on(t.counterpartyId, t.dueOn),
    index("invoice_issue_original").on(t.originalInvoiceId),
  ],
)

/** 入金の版。記録、消し込みのやり直し、取消を追記する。 */
export const invoicePaymentRevisions = sqliteTable(
  "invoice_payment_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("invoice_payment_counterparty").on(
      sql`json_extract(${t.snapshotJson}, '$.counterparty.id')`,
    ),
  ],
)

/** 入金の版ごとの消し込み。triggerが入金の版から写し、最新の版の行だけが今の消し込みになる。 */
export const invoiceAllocations = sqliteTable(
  "invoice_allocations",
  {
    paymentId: text("payment_id").notNull(),
    revision: integer("revision").notNull(),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoiceIssues.invoiceId, { onDelete: "restrict" }),
    amountMinor: integer("amount_minor").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.paymentId, t.revision, t.invoiceId] }),
    foreignKey({
      columns: [t.paymentId, t.revision],
      foreignColumns: [invoicePaymentRevisions.recordId, invoicePaymentRevisions.revision],
    }),
    index("invoice_allocation_invoice").on(t.invoiceId),
  ],
)
