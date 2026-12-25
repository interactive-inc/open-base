import { sql, type SQL } from "drizzle-orm"
import { sqliteTable, text, integer, primaryKey, unique, index } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import { catalogHeadTable } from "@open-base/core/lib/d1/catalog-head-table"

/** 番号から区切りの記号を除く式。 */
const withoutSymbols = (number: SQL) =>
  sql`replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(${number}, ' ', ''), '-', ''), '(', ''), ')', ''), '+', ''), '.', ''), '/', ''), 'ー', ''), '‐', ''), '−', '')`

/**
 * リードの版。会社名と読みと氏名、確かめた組織と人物、連絡の手段、得た経路と日、状態と対象外の理由、断られた記録、担当、取引を
 * 始めた日を追記する。索引は、担当、組織、人物、残した方、メールアドレス、番号の完全一致のために持つ。`lead_search` は、
 * 当たりの多い絞り方と名前の一部、従業員数と取得日の幅を、版の本文を読まずに確かめる。
 */
export const leadRevisions = sqliteTable(
  "lead_revisions",
  {
    recordId: text("record_id").notNull(),
    revision: integer("revision").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    recordedAt: text("recorded_at").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("lead_owner")
      .on(sql`json_extract(${t.snapshotJson}, '$.owner_employee_id')`, t.recordId)
      .where(sql`json_extract(${t.snapshotJson}, '$.owner_employee_id') IS NOT NULL`),
    index("lead_organization")
      .on(sql`json_extract(${t.snapshotJson}, '$.organization_id')`)
      .where(sql`json_extract(${t.snapshotJson}, '$.organization_id') IS NOT NULL`),
    index("lead_person")
      .on(sql`json_extract(${t.snapshotJson}, '$.person_id')`)
      .where(sql`json_extract(${t.snapshotJson}, '$.person_id') IS NOT NULL`),
    index("lead_duplicate_of")
      .on(sql`json_extract(${t.snapshotJson}, '$.duplicate_of_id')`)
      .where(sql`json_extract(${t.snapshotJson}, '$.duplicate_of_id') IS NOT NULL`),
    index("lead_email").on(sql`lower(json_extract(${t.snapshotJson}, '$.email'))`),
    index("lead_phone").on(withoutSymbols(sql`json_extract(${t.snapshotJson}, '$.phone')`)),
    index("lead_mobile_phone").on(
      withoutSymbols(sql`json_extract(${t.snapshotJson}, '$.mobile_phone')`),
    ),
    index("lead_fax").on(withoutSymbols(sql`json_extract(${t.snapshotJson}, '$.fax')`)),
    index("lead_search").on(
      t.recordId,
      t.revision,
      sql`json_extract(${t.snapshotJson}, '$.company_name')`,
      sql`json_extract(${t.snapshotJson}, '$.person_name')`,
      sql`json_extract(${t.snapshotJson}, '$.owner_employee_id')`,
      sql`json_extract(${t.snapshotJson}, '$.status')`,
      sql`json_extract(${t.snapshotJson}, '$.source')`,
      sql`json_extract(${t.snapshotJson}, '$.address.region')`,
      sql`json_extract(${t.snapshotJson}, '$.industry')`,
      sql`json_extract(${t.snapshotJson}, '$.employee_count')`,
      sql`json_extract(${t.snapshotJson}, '$.acquired_on')`,
      sql`json_extract(${t.snapshotJson}, '$.company_name_kana')`,
    ),
  ],
)

/** リードごとの最新の版。版を足すと trigger が一つ進め、リードを消すと trigger が消す。版は戻らない。 */
export const leadHeads = catalogHeadTable("lead_heads", leadRevisions)
