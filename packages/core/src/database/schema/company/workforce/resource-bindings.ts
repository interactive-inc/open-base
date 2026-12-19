import { sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-core"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"
import {
  companyResourceHeads,
  companyCommandReceipts,
} from "@open-base/core/database/schema/company/revision/journal"

export const companyWorkforceResourceBindings = sqliteTable(
  "company_workforce_resource_bindings",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    resourceType: text("resource_type", { enum: ["employee", "employment"] }).notNull(),
    resourceId: text("resource_id").notNull(),
    organizationId: text("organization_id").notNull(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    resourceRevision: integer("resource_revision").notNull(),
    lifecycleRevision: integer("lifecycle_revision").notNull(),
    lastActionId: text("last_action_id"),
  },
  (table) => [
    unique().on(table.resourceType, table.resourceId),
    foreignKey({
      columns: [table.organizationId, table.resourceType, table.resourceId],
      foreignColumns: [
        companyResourceHeads.organizationId,
        companyResourceHeads.resourceType,
        companyResourceHeads.resourceId,
      ],
    }).onDelete("restrict"),
    index("company_workforce_resource_bindings_employee_idx").on(
      table.employeeId,
      table.resourceType,
    ),
    check(
      "company_workforce_resource_binding_type",
      sql`${table.resourceType} IN ('employee', 'employment')`,
    ),
    check(
      "company_workforce_resource_binding_owner",
      sql`${table.resourceType} != 'employee' OR ${table.resourceId} = ${table.employeeId}`,
    ),
    check("company_workforce_resource_binding_revision", sql`${table.resourceRevision} > 0`),
    check(
      "company_workforce_resource_binding_lifecycle_revision",
      sql`${table.lifecycleRevision} >= 0`,
    ),
  ],
)

export const companyEmployeeResourceAdoptions = sqliteTable(
  "company_employee_resource_adoptions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    commandId: text("command_id").notNull().unique(),
    employeeId: text("employee_id")
      .notNull()
      .unique()
      .references(() => employees.id, { onDelete: "restrict" }),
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
    check("company_adoption_command", sql`length(${table.commandId}) BETWEEN 1 AND 200`),
    check(
      "company_adoption_fingerprint",
      sql`length(${table.fingerprint}) = 64 AND ${table.fingerprint} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check("company_adoption_reason", sql`length(trim(${table.reason})) BETWEEN 1 AND 1500`),
    check("company_adoption_expected", sql`${table.expectedRevision} >= 0`),
    check(
      "company_adoption_revision",
      sql`${table.organizationRevision} > ${table.expectedRevision} AND ${table.organizationRevision} <= ${table.expectedRevision} + 100`,
    ),
    check("company_adoption_day", sql`length(${table.observedOn}) = 10`),
    check(
      "company_adoption_digest",
      sql`length(${table.snapshotDigest}) = 64 AND ${table.snapshotDigest} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "company_adoption_source",
      sql`json_valid(${table.sourceJson}) AND length(CAST(${table.sourceJson} AS BLOB)) <= 750000`,
    ),
    check("company_adoption_recorded_at", sql`${table.recordedAt} >= 0`),
  ],
)

/** 旧等級・役職の確認時点の記録と公開履歴への接続証跡。 */

export const companyDefinitionResourceAdoptions = sqliteTable(
  "company_definition_resource_adoptions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id").notNull().default(COMPANY_DEFAULT_ORGANIZATION_ID),
    commandId: text("command_id").notNull(),
    resourceType: text("resource_type").notNull(),
    definitionId: integer("definition_id").notNull(),
    resourceId: text("resource_id").notNull(),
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
    unique().on(table.organizationId, table.commandId),
    unique().on(table.resourceType, table.definitionId),
    unique().on(table.organizationId, table.resourceType, table.resourceId),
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
      "company_definition_adoption_organization",
      sql`${table.organizationId} = ${sql.raw(`'${COMPANY_DEFAULT_ORGANIZATION_ID}'`)}`,
    ),
    check("company_definition_adoption_type", sql`${table.resourceType} IN ('grade', 'position')`),
    check("company_definition_adoption_id", sql`${table.definitionId} > 0`),
    check("company_definition_adoption_fingerprint", sql`length(${table.fingerprint}) = 64`),
    check(
      "company_definition_adoption_reason",
      sql`length(trim(${table.reason})) BETWEEN 1 AND 1000`,
    ),
    check(
      "company_definition_adoption_revision",
      sql`${table.expectedRevision} >= 0 AND ${table.organizationRevision} = ${table.expectedRevision} + 1`,
    ),
    check("company_definition_adoption_day", sql`length(${table.observedOn}) = 10`),
    check("company_definition_adoption_digest", sql`length(${table.snapshotDigest}) = 64`),
    check(
      "company_definition_adoption_source",
      sql`json_valid(${table.sourceJson}) AND length(CAST(${table.sourceJson} AS BLOB)) <= 20000
      AND json_extract(${table.sourceJson}, '$.definition.type') IS ${table.resourceType}
      AND json_extract(${table.sourceJson}, '$.definition.id') IS ${table.definitionId}
      AND json_extract(${table.sourceJson}, '$.organizationRevision') IS ${table.expectedRevision}`,
    ),
    check("company_definition_adoption_recorded", sql`${table.recordedAt} >= 0`),
  ],
)
