import { organizationUnits } from "@open-base/core/database/schema/company/organization/organization"
import { sql } from "drizzle-orm"
import { check, foreignKey, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-core"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"
import {
  companyOrganizations,
  companyResourceHeads,
  companyCommandReceipts,
} from "@open-base/core/database/schema/company/revision/journal"

export const companyOrganizationResourceBindings = sqliteTable(
  "company_organization_resource_bindings",
  {
    organizationUnitId: text("organization_unit_id")
      .primaryKey()
      .references(() => organizationUnits.id, { onDelete: "restrict" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => companyOrganizations.id, { onDelete: "restrict" }),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    check(
      "company_org_binding_default",
      sql`${table.organizationId} = ${sql.raw(`'${COMPANY_DEFAULT_ORGANIZATION_ID}'`)}`,
    ),
    check("company_org_binding_time", sql`${table.recordedAt} >= 0`),
  ],
)

export const companyOrganizationResourceAdoptions = sqliteTable(
  "company_organization_resource_adoptions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    commandId: text("command_id").notNull().unique(),
    organizationUnitId: text("organization_unit_id")
      .notNull()
      .unique()
      .references(() => organizationUnits.id, { onDelete: "restrict" }),
    fingerprint: text("fingerprint").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    expectedRevision: integer("expected_revision").notNull(),
    organizationRevision: integer("organization_revision").notNull(),
    observedOn: text("observed_on").notNull(),
    snapshotDigest: text("snapshot_digest").notNull(),
    sourceJson: text("source_json").notNull(),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    check("company_org_adoption_command", sql`length(${table.commandId}) BETWEEN 1 AND 200`),
    check(
      "company_org_adoption_fingerprint",
      sql`length(${table.fingerprint}) = 64 AND ${table.fingerprint} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check("company_org_adoption_reason", sql`length(trim(${table.reason})) BETWEEN 1 AND 1000`),
    check("company_org_adoption_expected", sql`${table.expectedRevision} >= 0`),
    check(
      "company_org_adoption_revision",
      sql`${table.organizationRevision} > ${table.expectedRevision} AND ${table.organizationRevision} <= ${table.expectedRevision} + 100`,
    ),
    check("company_org_adoption_day", sql`length(${table.observedOn}) = 10`),
    check(
      "company_org_adoption_digest",
      sql`length(${table.snapshotDigest}) = 64 AND ${table.snapshotDigest} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "company_org_adoption_source",
      sql`json_valid(${table.sourceJson}) AND length(CAST(${table.sourceJson} AS BLOB)) <= 750000`,
    ),
    check("company_org_adoption_recorded_at", sql`${table.recordedAt} >= 0`),
  ],
)

/** 外部業務台帳からCompany責務履歴へ接続した元記録を、改変不能な証跡として保持する。 */
export const companyResponsibilitySourceAdoptions = sqliteTable(
  "company_responsibility_source_adoptions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id").notNull().default(COMPANY_DEFAULT_ORGANIZATION_ID),
    sourceContext: text("source_context").notNull(),
    sourceKind: text("source_kind").notNull(),
    sourceNamespace: text("source_namespace").notNull(),
    freezeId: text("freeze_id").notNull(),
    sourceId: text("source_id").notNull(),
    sourceVersion: text("source_version").notNull(),
    commandId: text("command_id").notNull(),
    resourceType: text("resource_type").notNull().default("responsibility-assignment"),
    resourceId: text("resource_id").notNull(),
    resourceRevision: integer("resource_revision").notNull(),
    snapshotDigest: text("snapshot_digest").notNull(),
    sourceJson: text("source_json").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    expectedRevision: integer("expected_revision").notNull(),
    organizationRevision: integer("organization_revision").notNull(),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    unique().on(
      table.organizationId,
      table.sourceContext,
      table.sourceKind,
      table.sourceId,
      table.sourceVersion,
    ),
    unique().on(table.organizationId, table.commandId),
    foreignKey({
      columns: [table.organizationId, table.commandId],
      foreignColumns: [companyCommandReceipts.organizationId, companyCommandReceipts.commandId],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.organizationId, table.resourceType, table.resourceId],
      foreignColumns: [
        companyResourceHeads.organizationId,
        companyResourceHeads.resourceType,
        companyResourceHeads.resourceId,
      ],
    }).onDelete("restrict"),
    check(
      "company_responsibility_source_adoption_organization",
      sql`${table.organizationId} = ${sql.raw(`'${COMPANY_DEFAULT_ORGANIZATION_ID}'`)}`,
    ),
    check(
      "company_responsibility_source_adoption_identity",
      sql`length(trim(${table.sourceContext})) BETWEEN 1 AND 100
        AND length(trim(${table.sourceKind})) BETWEEN 1 AND 100
        AND length(trim(${table.sourceNamespace})) BETWEEN 1 AND 255
        AND length(trim(${table.sourceId})) BETWEEN 1 AND 255
        AND length(trim(${table.sourceVersion})) BETWEEN 1 AND 255`,
    ),
    check(
      "company_responsibility_source_adoption_resource",
      sql`${table.resourceType} = 'responsibility-assignment' AND ${table.resourceRevision} > 0`,
    ),
    check(
      "company_responsibility_source_adoption_digest",
      sql`length(${table.snapshotDigest}) = 64 AND ${table.snapshotDigest} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "company_responsibility_source_adoption_source",
      sql`json_valid(${table.sourceJson}) AND json_type(${table.sourceJson}) = 'object'
        AND length(CAST(${table.sourceJson} AS BLOB)) <= 750000`,
    ),
    check(
      "company_responsibility_source_adoption_reason",
      sql`length(trim(${table.reason})) BETWEEN 1 AND 2000`,
    ),
    check(
      "company_responsibility_source_adoption_revision",
      sql`${table.expectedRevision} >= 0
        AND ${table.organizationRevision} = ${table.expectedRevision} + 1`,
    ),
    check("company_responsibility_source_adoption_time", sql`${table.recordedAt} >= 0`),
  ],
)
/** 旧責務台帳の全件がCompanyへ接続済みであることを固定する、廃止判断の完了証跡。 */
export const companyResponsibilitySourceCutovers = sqliteTable(
  "company_responsibility_source_cutovers",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id").notNull().default(COMPANY_DEFAULT_ORGANIZATION_ID),
    sourceContext: text("source_context").notNull(),
    sourceKind: text("source_kind").notNull(),
    sourceNamespace: text("source_namespace").notNull(),
    freezeId: text("freeze_id").notNull().unique(),
    sourceCount: integer("source_count").notNull(),
    adoptedCount: integer("adopted_count").notNull(),
    sourceManifestDigest: text("source_manifest_digest").notNull(),
    sourceManifestJson: text("source_manifest_json").notNull(),
    auditEventId: text("audit_event_id").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    completedAt: integer("completed_at").notNull(),
  },
  (table) => [
    unique().on(table.organizationId, table.sourceContext, table.sourceKind),
    check(
      "company_responsibility_source_cutover_organization",
      sql`${table.organizationId} = ${sql.raw(`'${COMPANY_DEFAULT_ORGANIZATION_ID}'`)}`,
    ),
    check(
      "company_responsibility_source_cutover_identity",
      sql`length(trim(${table.sourceContext})) BETWEEN 1 AND 100
        AND length(trim(${table.sourceKind})) BETWEEN 1 AND 100
        AND length(trim(${table.sourceNamespace})) BETWEEN 1 AND 255`,
    ),
    check(
      "company_responsibility_source_cutover_counts",
      sql`${table.sourceCount} >= 0 AND ${table.adoptedCount} = ${table.sourceCount}`,
    ),
    check(
      "company_responsibility_source_cutover_digest",
      sql`length(${table.sourceManifestDigest}) = 64
        AND ${table.sourceManifestDigest} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "company_responsibility_source_cutover_manifest",
      sql`json_valid(${table.sourceManifestJson})
        AND json_type(${table.sourceManifestJson}) = 'array'
        AND json_array_length(${table.sourceManifestJson}) = ${table.sourceCount}
        AND length(CAST(${table.sourceManifestJson} AS BLOB)) <= 750000`,
    ),
    check("company_responsibility_source_cutover_time", sql`${table.completedAt} >= 0`),
  ],
)
