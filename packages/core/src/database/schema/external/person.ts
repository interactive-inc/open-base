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
import { catalogHeadTable } from "@open-base/core/lib/d1/catalog-head-table"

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

/** 社外の人物の版。氏名、読み、別名、外部リンク、状態を追記する。同名やメールアドレスの一致だけで記録を統合しない。 */
export const personRevisions = sqliteTable("person_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
])

/** 社外の人物ごとの最新の版。版を足すと trigger が一つ進め、人物を消すと trigger が消す。版は戻らない。 */
export const personHeads = catalogHeadTable("person_heads", personRevisions)

/** 社外の人物へのメモの版。個人情報として読める人を絞り、読んだ識別子と版だけを監査に残す。 */
export const personNoteRevisions = sqliteTable("person_note_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("person_note_person").on(sql`json_extract(${t.snapshotJson}, '$.person_id')`),
])

/** 社外の人物の最新の版が持つ外部リンク。版を足すとtriggerが入れ替え、一つの外部リンクは一つの人物にだけ属する。 */
export const personLinks = sqliteTable(
  "person_links",
  {
    kind: text("kind").notNull(),
    externalId: text("external_id").notNull(),
    personId: text("person_id").notNull(),
    revision: integer("revision").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.kind, t.externalId] }),
    index("person_links_person").on(t.personId),
    foreignKey({
      columns: [t.personId, t.revision],
      foreignColumns: [personRevisions.recordId, personRevisions.revision],
    }),
  ],
)

/** 社外の人物の登録の受付。同じ冪等キーの再送を、足した版か照合した版と、その結果に戻す。 */
export const personRegistrationReceipts = sqliteTable(
  "person_registration_receipts",
  {
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    requestDigest: text("request_digest").notNull(),
    personId: text("person_id").notNull(),
    revision: integer("revision").notNull(),
    outcome: text("outcome", { enum: ["created", "updated", "unchanged"] }).notNull(),
    requestId: text("request_id").notNull(),
    recordedAt: text("recorded_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.actorAccountId, t.idempotencyKey] }),
    foreignKey({
      columns: [t.personId, t.revision],
      foreignColumns: [personRevisions.recordId, personRevisions.revision],
    }),
  ],
)
