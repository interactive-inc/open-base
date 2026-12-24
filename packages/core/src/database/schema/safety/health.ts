import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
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

/** 健康の情報の担当者の指定の版。指定と解除はSystemの監査に残る。 */
export const healthDesignationRevisions = sqliteTable(
  "health_designation_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("health_designation_employee").on(sql`json_extract(${t.snapshotJson}, '$.employee_id')`),
  ],
)

/**
 * 健康診断、面接指導、ストレスチェックの実施と同意を得て受け取った結果の版。結果と意見の文は添付の識別子とハッシュ
 * だけを持つ。理由、異常の所見の有無、医師の意見、就業上の措置は、表、識別子、版に結び付けて暗号化した封筒（`sealed`）
 * に入れる。担当者だけが読み書きし、読み書きは閲覧の記録に残す。
 */
export const healthRecordRevisions = sqliteTable(
  "health_record_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("health_record_employee").on(
      sql`json_extract(${t.snapshotJson}, '$.employee_id')`,
      sql`json_extract(${t.snapshotJson}, '$.type')`,
    ),
  ],
)

/**
 * 健康の記録への読み書きと拒否の記録。Systemの監査とは別に持ち、担当者だけが読む。識別子と版だけを持ち、中身は
 * 持たない。暗号化し直した行は、元と今の鍵の識別子と行の数（`from_key_id`、`to_key_id`、`resealed_rows`）だけを持つ。
 */
export const healthAccessEvents = sqliteTable(
  "health_access_events",
  {
    id: text("id").primaryKey(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    occurredAt: text("occurred_at").notNull(),
    action: text("action").notNull(),
    outcome: text("outcome").notNull(),
    scope: text("scope"),
    subjectEmployeeId: text("subject_employee_id"),
    recordsJson: text("records_json").notNull(),
    fromKeyId: integer("from_key_id"),
    toKeyId: integer("to_key_id"),
    resealedRows: integer("resealed_rows"),
  },
  (t) => [index("health_access_event_subject").on(t.subjectEmployeeId)],
)

/**
 * 保存の期間を過ぎて消した記録。消した記録の識別子、種類、従業員、根拠の個人情報の請求の対応、保存の最後の日だけを
 * 持つ。この行がある記録だけを消せる。
 */
export const healthErasures = sqliteTable("health_erasures", {
  recordId: text("record_id").primaryKey(),
  recordType: text("record_type").notNull(),
  employeeId: text("employee_id").notNull(),
  privacyActionId: text("privacy_action_id").notNull(),
  retainUntil: text("retain_until").notNull(),
  erasedOn: text("erased_on").notNull(),
  actorAccountId: text("actor_account_id")
    .notNull()
    .references(() => systemAccounts.id, { onDelete: "restrict" }),
  requestId: text("request_id").notNull(),
  erasedAt: text("erased_at").notNull(),
})
