import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"

/** Company全体のoptimistic revision。全writeはこのrevisionをCASする。 */
export const companyOrganizations = sqliteTable("company_organizations", {
  id: text("id").primaryKey(),
  /** UUID へ移す前の組織 ID。移行前の記録を現在の行へ辿るために残す。 */
  legacyId: text("legacy_id").unique(),
  revision: integer("revision").notNull().default(0),
  name: text("name").notNull(),
  representativeName: text("representative_name").notNull(),
  /** 今日の表（従業員、部署、所属、上長、外部のアカウント）が写している日。null の間は台帳から読む。 */
  projectedOn: text("projected_on"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
})
/** 各Company resourceの現在projection。履歴はcompanyResourceRevisionsだけへ追記する。 */

export const companyResourceHeads = sqliteTable(
  "company_resource_heads",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => companyOrganizations.id, {
        onDelete: "restrict",
        onUpdate: "cascade",
      }),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id").notNull(),
    revision: integer("revision").notNull(),
    organizationRevision: integer("organization_revision").notNull(),
    state: text("state").notNull(),
    effectiveFrom: text("effective_from").notNull(),
    effectiveTo: text("effective_to"),
    attributesJson: text("attributes_json").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    unique().on(table.organizationId, table.resourceType, table.resourceId),
    index("company_resource_heads_type_effective_idx").on(
      table.organizationId,
      table.resourceType,
      table.effectiveFrom,
      table.effectiveTo,
    ),
    uniqueIndex("company_resource_heads_org_revision_idx").on(
      table.organizationId,
      table.organizationRevision,
      table.resourceType,
      table.resourceId,
    ),
    uniqueIndex("company_profile_organization_identity")
      .on(table.organizationId)
      .where(sql`${table.resourceType} = 'company-profile'`),
    check("company_resource_heads_revision_positive", sql`${table.revision} >= 1`),
    check("company_resource_heads_state_valid", sql`${table.state} IN ('active', 'void')`),
    check(
      "company_resource_heads_period_valid",
      sql`${table.effectiveTo} IS NULL OR ${table.effectiveTo} > ${table.effectiveFrom}`,
    ),
  ],
)
/** 訂正も削除も上書きせず、新revisionとして追記する監査可能な正本。 */

export const companyResourceRevisions = sqliteTable(
  "company_resource_revisions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => companyOrganizations.id, {
        onDelete: "restrict",
        onUpdate: "cascade",
      }),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id").notNull(),
    revision: integer("revision").notNull(),
    organizationRevision: integer("organization_revision").notNull(),
    state: text("state").notNull(),
    effectiveFrom: text("effective_from").notNull(),
    effectiveTo: text("effective_to"),
    attributesJson: text("attributes_json").notNull(),
    commandId: text("command_id").notNull(),
    actorAccountId: text("actor_account_id").notNull(),
    reason: text("reason").notNull(),
    evidenceReferencesJson: text("evidence_references_json").notNull().default("[]"),
    correctsRevision: integer("corrects_revision"),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    unique().on(table.organizationId, table.resourceType, table.resourceId, table.revision),
    index("company_resource_revisions_org_revision_idx").on(
      table.organizationId,
      table.organizationRevision,
      table.resourceType,
      table.resourceId,
    ),
    index("company_resource_revisions_command_idx").on(table.organizationId, table.commandId),
    /**
     * account-employee-link の改訂行だけの部分索引。有効期間ビューの内側の走査をこの行集合に絞る。
     * resource_type 先頭の通常索引にすると、person / employee を IN で引く ranked_workforce_resources
     * CTE の実行計画まで変わり本番で 50 倍の走査になったため、述語付きで他の読みから見えなくする
     */
    index("company_resource_revisions_account_link_idx")
      .on(table.organizationId, table.resourceId)
      .where(sql`${table.resourceType} = 'account-employee-link'`),
    /**
     * 属性で絞る照会が版を選ぶ前に候補の resource を引く部分式索引。種別の述語が一致しない照会からは使われない。
     */
    index("company_resource_revisions_link_account_lookup_idx")
      .on(table.organizationId, sql`json_extract(${table.attributesJson}, '$.accountId')`)
      .where(sql`${table.resourceType} = 'account-employee-link'`),
    /** 一人の従業員に関わる記録を引く索引。属性を持つ行だけを入れ、種別だけで選ぶ照会からは見えなくする。 */
    index("company_resource_revisions_employee_lookup_idx")
      .on(
        table.organizationId,
        sql`json_extract(${table.attributesJson}, '$.employeeId')`,
        table.resourceType,
      )
      .where(sql`json_extract(${table.attributesJson}, '$.employeeId') IS NOT NULL`),
    /** 一人の人物に関わる記録を引く索引。 */
    index("company_resource_revisions_person_lookup_idx")
      .on(
        table.organizationId,
        sql`json_extract(${table.attributesJson}, '$.personId')`,
        table.resourceType,
      )
      .where(sql`json_extract(${table.attributesJson}, '$.personId') IS NOT NULL`),
    index("company_resource_revisions_manager_lookup_idx")
      .on(table.organizationId, sql`json_extract(${table.attributesJson}, '$.managerEmployeeId')`)
      .where(sql`json_extract(${table.attributesJson}, '$.managerEmployeeId') IS NOT NULL`),
    /** 訂正版の照合を resource ごとに閉じる部分索引。訂正を持つ版だけを対象にする。 */
    index("company_resource_revisions_correction_idx")
      .on(
        table.organizationId,
        table.resourceType,
        table.resourceId,
        table.correctsRevision,
        table.organizationRevision,
      )
      .where(sql`${table.correctsRevision} IS NOT NULL`),
    check("company_resource_revisions_revision_positive", sql`${table.revision} >= 1`),
    check(
      "company_resource_revisions_correction_target_valid",
      sql`${table.correctsRevision} IS NULL OR (${table.correctsRevision} >= 1 AND ${table.correctsRevision} < ${table.revision})`,
    ),
    check("company_resource_revisions_state_valid", sql`${table.state} IN ('active', 'void')`),
    check(
      "company_resource_revisions_period_valid",
      sql`${table.effectiveTo} IS NULL OR ${table.effectiveTo} > ${table.effectiveFrom}`,
    ),
  ],
)
/** idempotencyとoptimistic lockを同じtransaction内で確定するcommand receipt。 */

export const companyCommandReceipts = sqliteTable(
  "company_command_receipts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => companyOrganizations.id, {
        onDelete: "restrict",
        onUpdate: "cascade",
      }),
    commandId: text("command_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    expectedRevision: integer("expected_revision").notNull(),
    organizationRevision: integer("organization_revision").notNull(),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    unique().on(table.organizationId, table.commandId),
    check(
      "company_command_receipts_revision_valid",
      sql`${table.expectedRevision} >= 0 AND ${table.organizationRevision} > ${table.expectedRevision}`,
    ),
  ],
)
/** 公開resourceの所有者と、同じtransactionで反映したEmployeeの版を固定する。 */
