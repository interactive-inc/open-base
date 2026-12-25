import { sql } from "drizzle-orm"
import { check, foreignKey, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import { employees } from "@open-base/core/database/schema/company/revision/today"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import {
  companyOrganizations,
  companyCommandReceipts,
} from "@open-base/core/database/schema/company/revision"

export const companyBootstrapReceipts = sqliteTable(
  "company_bootstrap_receipts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    commandId: text("command_id").notNull().unique(),
    organizationId: text("organization_id")
      .notNull()
      .unique()
      .references(() => companyOrganizations.id),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id),
    fingerprint: text("fingerprint").notNull(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    organizationRevision: integer("organization_revision").notNull(),
    declarationJson: text("declaration_json").notNull(),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    check("company_bootstrap_command", sql`length(${table.commandId}) BETWEEN 1 AND 200`),
    check(
      "company_bootstrap_default",
      sql`${table.organizationId} = ${sql.raw(`'${CompanyOrganizationIdValue.DEFAULT}'`)}`,
    ),
    check(
      "company_bootstrap_fingerprint",
      sql`length(${table.fingerprint}) = 64 AND ${table.fingerprint} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check("company_bootstrap_revision", sql`${table.organizationRevision} > 0`),
    check("company_bootstrap_declaration", sql`json_valid(${table.declarationJson})`),
    check("company_bootstrap_time", sql`${table.recordedAt} >= 0`),
  ],
)

/** 組織単位の操作の受付。送り直しを見分けるためだけに残し、変えた内容と理由は台帳の版が持つ。 */
export const companyOrganizationChangeReceipts = sqliteTable(
  "company_organization_change_receipts",
  {
    id: text("id").primaryKey(),
    requestFingerprint: text("request_fingerprint").notNull(),
    organizationUnitId: text("organization_unit_id").notNull(),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    check(
      "company_organization_change_receipt_fingerprint",
      sql`length(${table.requestFingerprint}) = 64 AND ${table.requestFingerprint} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "company_organization_change_receipt_unit",
      sql`length(${table.organizationUnitId}) BETWEEN 1 AND 128`,
    ),
    check("company_organization_change_receipt_time", sql`${table.recordedAt} >= 0`),
  ],
)

export const companyProfileChangeReceipts = sqliteTable(
  "company_profile_change_receipts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => companyOrganizations.id),
    commandId: text("command_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id),
    organizationRevision: integer("organization_revision").notNull(),
    declarationJson: text("declaration_json").notNull(),
    sourceJson: text("source_json").notNull(),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    unique().on(table.organizationId, table.commandId),
    foreignKey({
      columns: [table.organizationId, table.commandId],
      foreignColumns: [companyCommandReceipts.organizationId, companyCommandReceipts.commandId],
    }),
    check(
      "company_profile_change_fingerprint",
      sql`length(${table.fingerprint}) = 64 AND ${table.fingerprint} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check("company_profile_change_revision", sql`${table.organizationRevision} > 0`),
    check("company_profile_change_declaration", sql`json_valid(${table.declarationJson})`),
    check("company_profile_change_source", sql`json_valid(${table.sourceJson})`),
    check("company_profile_change_time", sql`${table.recordedAt} >= 0`),
  ],
)
