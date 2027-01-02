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
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

/**
 * 立て替えた経費の版。下書きの訂正、承認、払い戻しの記録、取消を追記し、承認した版の内容は変えない。
 * 証憑は外さずに後ろへ足す。
 */
export const expenseRevisions = sqliteTable(
  "expense_revisions",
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
    index("expense_claimant").on(sql`json_extract(${t.snapshotJson}, '$.claimant.account_id')`),
    index("expense_payee").on(sql`json_extract(${t.snapshotJson}, '$.payee.counterparty.id')`),
    index("expense_spent_on").on(sql`json_extract(${t.snapshotJson}, '$.spent_on')`),
    index("expense_corrects").on(sql`json_extract(${t.snapshotJson}, '$.corrects.expense_id')`),
  ],
)

/**
 * 申請中か承認した経費が結んでいる証憑の内容のハッシュ。同じ内容の証憑を二つの経費で申請しないよう、
 * triggerが版から写し、経費を取り下げるか取り消したときにだけ外す。直接は書かない。
 */
export const expenseReceipts = sqliteTable(
  "expense_receipts",
  {
    sha256: text("sha256").primaryKey(),
    expenseId: text("expense_id").notNull(),
    revision: integer("revision").notNull(),
    attachmentId: text("attachment_id").notNull(),
    heldAt: text("held_at").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.expenseId, t.revision],
      foreignColumns: [expenseRevisions.recordId, expenseRevisions.revision],
    }),
    index("expense_receipt_expense").on(t.expenseId),
  ],
)

/** 経費の最新の版の明細。版を足すたびにtriggerが入れ替え、業務のコードは書かない。金額は税込の円。 */
export const expenseLines = sqliteTable(
  "expense_lines",
  {
    expenseId: text("expense_id").notNull(),
    lineNo: integer("line_no").notNull(),
    revision: integer("revision").notNull(),
    status: text("status").notNull(),
    spentOn: text("spent_on").notNull(),
    projectId: text("project_id"),
    organizationId: text("organization_id"),
    amountMinor: integer("amount_minor").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.expenseId, t.lineNo] }),
    index("expense_line_project")
      .on(t.projectId)
      .where(sql`${t.projectId} IS NOT NULL`),
  ],
)
