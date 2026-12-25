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

/**
 * 問い合わせの版。件名、内容、経路、受け付けた日時、相手、相手の区分、担当者、指すリードと商談、状態を追記する。索引は、相手、
 * 担当者、リード、商談で引くためと、受け付けた日時の順に並べるために持つ。日時は時差を含めて受け取ったまま残すので、時刻に
 * 直して並べる。
 */
export const inquiryRevisions = sqliteTable("inquiry_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("inquiry_requester_person")
    .on(sql`json_extract(${t.snapshotJson}, '$.requester.person_id')`)
    .where(sql`json_extract(${t.snapshotJson}, '$.requester.person_id') IS NOT NULL`),
  index("inquiry_requester_organization")
    .on(sql`json_extract(${t.snapshotJson}, '$.requester.organization_id')`)
    .where(sql`json_extract(${t.snapshotJson}, '$.requester.organization_id') IS NOT NULL`),
  index("inquiry_requester_counterparty")
    .on(sql`json_extract(${t.snapshotJson}, '$.requester.counterparty_id')`)
    .where(sql`json_extract(${t.snapshotJson}, '$.requester.counterparty_id') IS NOT NULL`),
  index("inquiry_assignee")
    .on(sql`json_extract(${t.snapshotJson}, '$.assignee_id')`)
    .where(sql`json_extract(${t.snapshotJson}, '$.assignee_id') IS NOT NULL`),
  index("inquiry_lead")
    .on(sql`json_extract(${t.snapshotJson}, '$.lead_id')`)
    .where(sql`json_extract(${t.snapshotJson}, '$.lead_id') IS NOT NULL`),
  index("inquiry_opportunity")
    .on(sql`json_extract(${t.snapshotJson}, '$.opportunity_id')`)
    .where(sql`json_extract(${t.snapshotJson}, '$.opportunity_id') IS NOT NULL`),
  index("inquiry_received").on(sql`julianday(json_extract(${t.snapshotJson}, '$.received_at'))`),
])

/** 対応の経過。回答と社内のメモを一件ずつ追記し、版を足さない。訂正は訂正する記録を指す新しい記録で持つ。 */
export const inquiryEntries = sqliteTable("inquiry_entries", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("inquiry_entry_inquiry").on(sql`json_extract(${t.snapshotJson}, '$.inquiry_id')`),
])

/** 台帳にいない相手を社外の人物か組織に結び付ける記録の版。提案、確定、却下、取り下げと根拠を持つ。 */
export const inquiryLinkRevisions = sqliteTable(
  "inquiry_link_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("inquiry_link_inquiry").on(sql`json_extract(${t.snapshotJson}, '$.inquiry_id')`),
    index("inquiry_link_person").on(sql`json_extract(${t.snapshotJson}, '$.target.person_id')`),
  ],
)

/** カスタマーハラスメントの事案の版。申し出と、指定したロールへの引き上げを持つ。 */
export const inquiryHarassmentRevisions = sqliteTable(
  "inquiry_harassment_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("inquiry_harassment_inquiry").on(sql`json_extract(${t.snapshotJson}, '$.inquiry_id')`),
  ],
)

/**
 * 問い合わせの内容の消去の記録。消した後も、問い合わせ、消した区分、消した人、日時を残す。この記録がある問い合わせ
 * だけ、版と経過と結び付けの自由記述を null に置き換えられる。
 */
export const inquiryErasures = sqliteTable(
  "inquiry_erasures",
  {
    inquiryId: text("inquiry_id").primaryKey(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    erasedAt: text("erased_at").notNull(),
    basis: text("basis").notNull(),
    revision: integer("revision").notNull(),
  },
  (t) => [unique().on(t.actorAccountId, t.idempotencyKey)],
)
