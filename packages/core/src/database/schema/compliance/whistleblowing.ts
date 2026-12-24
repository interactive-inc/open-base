import { sql } from "drizzle-orm"
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  index,
  uniqueIndex,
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
 * 受け付けた通報と相談。送った人のアカウント、主体、セッション、IPアドレス、要求の識別子、時刻の列を持たない。
 * 受け付けた日だけを会社の暦日で持ち、確認の番号はハッシュだけを持つ。中身（`content_json`）は種類と名乗りの区分だけを
 * 平文で持ち、ほかは表、識別子、版に結び付けて暗号化した封筒（`sealed`）に入れる。
 */
export const whistleblowingReports = sqliteTable("whistleblowing_reports", {
  id: text("id").primaryKey(),
  receivedOn: text("received_on").notNull(),
  followUpCodeSha256: text("follow_up_code_sha256").notNull().unique(),
  contentJson: text("content_json").notNull(),
})

/**
 * 通報者からの要求の冪等キーのハッシュ。受け付けと追加の情報の再送を見分けるためだけに持ち、期限を過ぎたら消す。
 */
export const whistleblowingRequestKeys = sqliteTable("whistleblowing_request_keys", {
  keySha256: text("key_sha256").primaryKey(),
  reportId: text("report_id")
    .notNull()
    .references(() => whistleblowingReports.id, { onDelete: "restrict" }),
  target: text("target").notNull(),
  sequence: integer("sequence"),
  digest: text("digest").notNull(),
  sealedCode: text("sealed_code"),
  expiresOn: text("expires_on").notNull(),
})

/** 通報者が確認の番号で足した情報。追記だけで、受け付けた日だけを持つ。中身はすべて暗号化した封筒に入れる。 */
export const whistleblowingReporterMessages = sqliteTable(
  "whistleblowing_reporter_messages",
  {
    reportId: text("report_id")
      .notNull()
      .references(() => whistleblowingReports.id, { onDelete: "restrict" }),
    sequence: integer("sequence").notNull(),
    receivedOn: text("received_on").notNull(),
    contentJson: text("content_json").notNull(),
  },
  (t) => [primaryKey({ columns: [t.reportId, t.sequence] })],
)

/** 担当者が足す通報の版。記録の識別子は通報の識別子。理由は暗号化した封筒に入れる。 */
export const whistleblowingReportRevisions = sqliteTable(
  "whistleblowing_report_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 調査の経過、是正の措置、通報者への通知。追記だけで、訂正は元の記録を指す新しい記録。本文は暗号化した封筒に入れる。 */
export const whistleblowingEntries = sqliteTable(
  "whistleblowing_entries",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("whistleblowing_entry_report").on(sql`json_extract(${t.snapshotJson}, '$.report_id')`),
    uniqueIndex("whistleblowing_entry_corrects")
      .on(sql`json_extract(${t.snapshotJson}, '$.corrects_id')`)
      .where(sql`json_type(${t.snapshotJson}, '$.corrects_id') = 'text'`),
  ],
)

/** 担当者の指定の版。 */
export const whistleblowingDesignationRevisions = sqliteTable(
  "whistleblowing_designation_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("whistleblowing_designation_employee").on(
      sql`json_extract(${t.snapshotJson}, '$.employee_id')`,
    ),
  ],
)

/** 窓口と担当者を周知した記録の版。 */
export const whistleblowingNoticeRevisions = sqliteTable(
  "whistleblowing_notice_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/**
 * 通報ごとに担当者を外す記録の版（利益相反の排除）。外された担当者はその通報を読み書きできない。理由は担当者だけが
 * 読み、暗号化した封筒に入れる。通報の監査には識別子と版だけを残す。
 */
export const whistleblowingExclusionRevisions = sqliteTable(
  "whistleblowing_exclusion_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("whistleblowing_exclusion_report").on(
      sql`json_extract(${t.snapshotJson}, '$.report_id')`,
      sql`json_extract(${t.snapshotJson}, '$.employee_id')`,
    ),
  ],
)

/**
 * 通報の記録への読み書きと拒否の監査。Systemの監査とは別に持ち、担当者だけが読む。識別子と版だけを持ち、中身は
 * 持たない。通報者の行はアカウント、要求の識別子、時刻を持たず、日だけを持つ。運用する人が暗号化し直した行は、
 * 通報を指さず、元と今の鍵の識別子と行の数（`from_key_id`、`to_key_id`、`resealed_rows`）だけを持つ。
 */
export const whistleblowingAccessEvents = sqliteTable(
  "whistleblowing_access_events",
  {
    id: text("id").primaryKey(),
    actor: text("actor").notNull(),
    actorAccountId: text("actor_account_id").references(() => systemAccounts.id, {
      onDelete: "restrict",
    }),
    requestId: text("request_id"),
    occurredAt: text("occurred_at"),
    occurredOn: text("occurred_on").notNull(),
    action: text("action").notNull(),
    outcome: text("outcome").notNull(),
    reportId: text("report_id"),
    recordsJson: text("records_json").notNull(),
    fromKeyId: integer("from_key_id"),
    toKeyId: integer("to_key_id"),
    resealedRows: integer("resealed_rows"),
  },
  (t) => [index("whistleblowing_access_event_report").on(t.reportId)],
)

/** 確認の番号を誤った試行の時刻。どの通報にも、誰にも結び付けず、件数を数えるためだけに持つ。 */
export const whistleblowingFollowUpFailures = sqliteTable("whistleblowing_follow_up_failures", {
  id: integer("id").primaryKey(),
  failedAt: integer("failed_at").notNull(),
})
