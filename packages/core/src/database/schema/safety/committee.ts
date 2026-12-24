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

/** 安全委員会、衛生委員会、安全衛生委員会の構成の版。委員はCompanyの従業員の識別子で指す。 */
export const committeeRevisions = sqliteTable("committee_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
])

/** 委員会の開催ごとの議事と周知の記録の版。 */
export const committeeMeetingRevisions = sqliteTable(
  "committee_meeting_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("committee_meeting_committee").on(sql`json_extract(${t.snapshotJson}, '$.committee_id')`),
  ],
)
