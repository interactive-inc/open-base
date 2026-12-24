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

/** 個人情報の請求の版。種類、請求者、代理人、範囲、受け付けた日時、期限、状態、案、応答を追記する。 */
export const privacyRequestRevisions = sqliteTable(
  "privacy_request_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("privacy_request_person").on(
      sql`json_extract(${t.snapshotJson}, '$.requester.person_id')`,
    ),
    index("privacy_request_employee").on(
      sql`json_extract(${t.snapshotJson}, '$.requester.employee_id')`,
    ),
  ],
)

/** 本人確認の記録。追記だけで、確認した人は記録した人のアカウントで持つ。 */
export const privacyRequestVerifications = sqliteTable(
  "privacy_request_verifications",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("privacy_verification_request").on(sql`json_extract(${t.snapshotJson}, '$.request_id')`),
  ],
)

/** 請求に応じた対応の記録。開示した記録の参照、訂正した版の参照、利用の停止の範囲、消去の引き渡しを追記する。 */
export const privacyRequestActions = sqliteTable(
  "privacy_request_actions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("privacy_action_request").on(sql`json_extract(${t.snapshotJson}, '$.request_id')`),
  ],
)

/** 個人データの第三者提供と第三者からの受領の記録の版。保存の期限を持つ。 */
export const privacyProvisionRevisions = sqliteTable(
  "privacy_provision_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 保有個人データの公表事項の版。 */
export const privacyNoticeRevisions = sqliteTable(
  "privacy_notice_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)
