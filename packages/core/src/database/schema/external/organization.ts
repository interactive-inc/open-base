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

/**
 * 社外の組織の版。名称、別名、法人番号、外部リンク、状態、相手の仕事と規模を追記する。`organization_search` は、名称と読みと別名の
 * 一部、都道府県か州、業種、従業員数と売上高の幅、決算の月を、版の本文を読まずに確かめる。
 */
export const organizationRevisions = sqliteTable(
  "organization_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("organization_corporate_number").on(
      sql`json_extract(${t.snapshotJson}, '$.corporate_number')`,
    ),
    index("organization_search").on(
      t.recordId,
      t.revision,
      sql`json_extract(${t.snapshotJson}, '$.name')`,
      sql`json_extract(${t.snapshotJson}, '$.aliases')`,
      sql`json_extract(${t.snapshotJson}, '$.corporate_number')`,
      sql`json_extract(${t.snapshotJson}, '$.region')`,
      sql`json_extract(${t.snapshotJson}, '$.industry')`,
      sql`json_extract(${t.snapshotJson}, '$.employee_count')`,
      sql`json_extract(${t.snapshotJson}, '$.name_kana')`,
      sql`json_extract(${t.snapshotJson}, '$.annual_revenue_yen')`,
      sql`json_extract(${t.snapshotJson}, '$.fiscal_year_end_month')`,
    ),
  ],
)

/** 社外の組織ごとの最新の版。版を足すと trigger が一つ進め、組織を消すと trigger が消す。版は戻らない。 */
export const organizationHeads = catalogHeadTable("organization_heads", organizationRevisions)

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

/** 組織どうしの関係の版。団体の会員と、親会社か本社を、始まりと終わりの日で追記する。二つの組織と種類は最初の版から変えない。 */
export const organizationRelationRevisions = sqliteTable(
  "organization_relation_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("organization_relation_from").on(
      sql`json_extract(${t.snapshotJson}, '$.from_organization_id')`,
      sql`json_extract(${t.snapshotJson}, '$.to_organization_id')`,
    ),
    index("organization_relation_to").on(
      sql`json_extract(${t.snapshotJson}, '$.to_organization_id')`,
    ),
  ],
)

/** 社外の組織の最新の版が持つ外部リンク。版を足すとtriggerが入れ替え、一つの外部リンクは一つの組織にだけ属する。 */
export const organizationLinks = sqliteTable(
  "organization_links",
  {
    kind: text("kind").notNull(),
    externalId: text("external_id").notNull(),
    organizationId: text("organization_id").notNull(),
    revision: integer("revision").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.kind, t.externalId] }),
    index("organization_links_organization").on(t.organizationId),
    foreignKey({
      columns: [t.organizationId, t.revision],
      foreignColumns: [organizationRevisions.recordId, organizationRevisions.revision],
    }),
  ],
)

/** 社外の組織の登録の受付。同じ冪等キーの再送を、足した版か照合した版と、その結果に戻す。 */
export const organizationRegistrationReceipts = sqliteTable(
  "organization_registration_receipts",
  {
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    requestDigest: text("request_digest").notNull(),
    organizationId: text("organization_id").notNull(),
    revision: integer("revision").notNull(),
    outcome: text("outcome", { enum: ["created", "updated", "unchanged"] }).notNull(),
    requestId: text("request_id").notNull(),
    recordedAt: text("recorded_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.actorAccountId, t.idempotencyKey] }),
    foreignKey({
      columns: [t.organizationId, t.revision],
      foreignColumns: [organizationRevisions.recordId, organizationRevisions.revision],
    }),
  ],
)
