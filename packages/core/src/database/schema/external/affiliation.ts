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

/** 社外の人物の所属の版。人物、組織、部署、役職、半開区間の期間、終わり方を追記する。 */
export const affiliationRevisions = sqliteTable("affiliation_revisions", revisionColumns(), (t) => [
  primaryKey({ columns: [t.recordId, t.revision] }),
  unique().on(t.actorAccountId, t.idempotencyKey),
  index("affiliation_person").on(sql`json_extract(${t.snapshotJson}, '$.person_id')`),
  index("affiliation_organization").on(sql`json_extract(${t.snapshotJson}, '$.organization_id')`),
])

/** 所属に付けた、相手側の決裁の流れでの役割の版。根拠と確かめた日を持ち、記録した人は版の記録者で残す。 */
export const affiliationRoleRevisions = sqliteTable(
  "affiliation_role_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("affiliation_role_affiliation").on(
      sql`json_extract(${t.snapshotJson}, '$.affiliation_id')`,
    ),
  ],
)

/** 所属へのメモの版。個人情報として読める人を絞り、読んだ識別子と版だけを監査に残す。 */
export const affiliationNoteRevisions = sqliteTable(
  "affiliation_note_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("affiliation_note_affiliation").on(
      sql`json_extract(${t.snapshotJson}, '$.affiliation_id')`,
    ),
  ],
)
