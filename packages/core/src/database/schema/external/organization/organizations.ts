import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-core"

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

/** 社外の組織の版。名称、別名、法人番号、状態を追記する。 */
export const organizationRevisions = sqliteTable(
  "organization_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("organization_corporate_number").on(
      sql`json_extract(${t.snapshotJson}, '$.corporate_number')`,
    ),
  ],
)

/** 社外の組織の部署の版。期間ごとの名称と親の部署、統合と廃止を追記する。組織は最初の版から変えない。 */
export const organizationDepartmentRevisions = sqliteTable(
  "organization_department_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("organization_department_organization").on(
      sql`json_extract(${t.snapshotJson}, '$.organization_id')`,
    ),
  ],
)

/** 社外の組織と部署へのメモの版。読める人を絞り、読んだ識別子と版だけを監査に残す。 */
export const organizationNoteRevisions = sqliteTable(
  "organization_note_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("organization_note_organization").on(
      sql`json_extract(${t.snapshotJson}, '$.organization_id')`,
    ),
  ],
)
