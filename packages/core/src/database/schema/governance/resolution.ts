import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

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

/** 株主総会、取締役会、監査役会の版。出席者は会議の日の版を固定して持つ。 */
export const resolutionMeetingRevisions = sqliteTable(
  "resolution_meeting_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 議題ごとの決議の結果の版。記録の識別子は議題の識別子。 */
export const resolutionItemRevisions = sqliteTable(
  "resolution_item_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("resolution_item_meeting").on(sql`json_extract(${t.snapshotJson}, '$.meeting_id')`),
  ],
)

/** 議事録の版。記録の識別子は会議の識別子。確定した版は変えず、訂正は新しい版にする。 */
export const resolutionMinutesRevisions = sqliteTable(
  "resolution_minutes_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 議事録の署名と、外で検証した結果。追記だけ。 */
export const resolutionMinutesSignatures = sqliteTable(
  "resolution_minutes_signatures",
  { sequence: integer("sequence").primaryKey(), ...revisionColumns() },
  (t) => [
    unique().on(t.recordId, t.revision),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("resolution_signature_meeting").on(sql`json_extract(${t.snapshotJson}, '$.meeting_id')`),
  ],
)

/** 決議の省略に関する定款の定めの版。会社に一つの記録。 */
export const resolutionArticleRevisions = sqliteTable(
  "resolution_article_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 決議の省略の提案の版。対象者は提案した日の版を固定して持つ。 */
export const resolutionWrittenRevisions = sqliteTable(
  "resolution_written_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 決議の省略への同意と異議。追記だけで、一人に一つ。 */
export const resolutionWrittenConsents = sqliteTable(
  "resolution_written_consents",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("resolution_consent_written").on(
      sql`json_extract(${t.snapshotJson}, '$.written_resolution_id')`,
    ),
  ],
)

/** 議事録と決議の省略の書面の閲覧と謄写の請求の版。 */
export const resolutionInspectionRevisions = sqliteTable(
  "resolution_inspection_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/**
 * 0055で移した、Companyの役職の任期を指していた記録。元の表の名前と行の順とともに元の列のまま持ち、更新と削除を拒む。
 * 役員等の任期に対応させる手がかりが無いので書き換えず、読み取りの操作も持たない。
 */
export const resolutionLegacyRevisions = sqliteTable(
  "resolution_legacy_revisions",
  {
    sourceTable: text("source_table").notNull(),
    ...revisionColumns(),
    sourceRowid: integer("source_rowid").notNull(),
  },
  (t) => [primaryKey({ columns: [t.sourceTable, t.recordId, t.revision] })],
)
