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
 * 社外の連絡先の版。持ち主（人物、所属、組織、部署）、メールアドレスか電話番号か住所、用途、有効期間、宣伝のメールの
 * 同意と拒否を追記する。
 */
export const contactRevisions = sqliteTable("contact_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("contact_owner_person").on(sql`json_extract(${t.snapshotJson}, '$.owner.person_id')`),
  index("contact_owner_organization").on(
    sql`json_extract(${t.snapshotJson}, '$.owner.organization_id')`,
  ),
])

/**
 * 旧来の社外担当者の版。`0046_external_affiliations_contacts.sql` で人物、所属、連絡先に写し、追記も拒否する読み取り
 * だけの表として残す。コードからは読まない。
 */
export const contactCatalogRevisions = sqliteTable(
  "contact_catalog_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)
