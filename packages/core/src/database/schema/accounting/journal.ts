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

/** 勘定科目と補助科目の版。導入先が定め、科目の番号と区分は最初の版から変えない。 */
export const journalAccountRevisions = sqliteTable(
  "journal_account_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("journal_account_code").on(sql`json_extract(${t.snapshotJson}, '$.code')`),
  ],
)

/** 仕訳の版。下書きの訂正、計上、下書きの取消を追記し、計上した版は変えない。 */
export const journalEntryRevisions = sqliteTable(
  "journal_entry_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("journal_entry_date").on(sql`json_extract(${t.snapshotJson}, '$.entry_date')`),
    index("journal_entry_source").on(sql`json_extract(${t.snapshotJson}, '$.source.record_id')`),
  ],
)

/** 月と年度の締めの版。締め、締めの解除とその申請を追記する。 */
export const journalPeriodRevisions = sqliteTable(
  "journal_period_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("journal_period_key").on(sql`json_extract(${t.snapshotJson}, '$.period_key')`),
  ],
)

/** 計上した仕訳。計上の版を追記したときにtriggerが作り、番号を計上の順に振る。 */
export const journalPostings = sqliteTable(
  "journal_postings",
  {
    entryId: text("entry_id").primaryKey(),
    revision: integer("revision").notNull(),
    number: integer("number").notNull().unique(),
    entryDate: text("entry_date").notNull(),
    totalMinor: integer("total_minor").notNull(),
    counterpartyId: text("counterparty_id"),
    reversesEntryId: text("reverses_entry_id").unique(),
    replacesEntryId: text("replaces_entry_id"),
    postedAt: text("posted_at").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.entryId, t.revision],
      foreignColumns: [journalEntryRevisions.recordId, journalEntryRevisions.revision],
    }),
    index("journal_posting_date").on(t.entryDate),
    index("journal_posting_counterparty").on(t.counterpartyId),
  ],
)

/** 計上した仕訳の明細。元帳と試算表の集計に使い、triggerが計上の版から写す。 */
export const journalLines = sqliteTable(
  "journal_lines",
  {
    entryId: text("entry_id")
      .notNull()
      .references(() => journalPostings.entryId, { onDelete: "restrict" }),
    lineNo: integer("line_no").notNull(),
    entryDate: text("entry_date").notNull(),
    side: text("side").notNull(),
    accountCode: text("journal_account_code").notNull(),
    subAccountCode: text("sub_account_code"),
    amountMinor: integer("amount_minor").notNull(),
    counterpartyId: text("counterparty_id"),
    /** 行の案件。案件を指さない行では null。 */
    projectId: text("project_id"),
    /** 行の部門。行に無ければ仕訳の部門。 */
    organizationId: text("organization_id"),
  },
  (t) => [
    primaryKey({ columns: [t.entryId, t.lineNo] }),
    index("journal_line_project")
      .on(t.projectId)
      .where(sql`${t.projectId} IS NOT NULL`),
    index("journal_line_organization")
      .on(t.organizationId, t.entryDate)
      .where(sql`${t.organizationId} IS NOT NULL`),
    index("journal_line_account").on(t.accountCode, t.entryDate),
    index("journal_line_date").on(t.entryDate),
  ],
)
