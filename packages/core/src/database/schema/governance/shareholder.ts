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

/** 株式の種類の版。名前と発行済みの総数を有効日とともに追記する。 */
export const shareholderClassRevisions = sqliteTable(
  "shareholder_class_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 株主名簿の記載の版。氏名か名称と住所を名簿に書いたとおりに、有効日とともに追記する。 */
export const shareholderRevisions = sqliteTable("shareholder_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
])

/** 名簿の記載と社外の人物か組織との結び付けの版。記録の識別子は株主の識別子。 */
export const shareholderLinkRevisions = sqliteTable(
  "shareholder_link_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("shareholder_link_subject").on(sql`json_extract(${t.snapshotJson}, '$.subject')`),
  ],
)

/** 株式の異動。追記だけで、誤りは逆の異動を足して直す。 */
export const shareholderMovements = sqliteTable("shareholder_movements", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("shareholder_movement_effective").on(
    sql`json_extract(${t.snapshotJson}, '$.effective_on')`,
  ),
])

/** 株主名簿の閲覧と謄写の請求の版。 */
export const shareholderInspectionRevisions = sqliteTable(
  "shareholder_inspection_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)
