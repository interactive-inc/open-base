import { organizationUnits } from "@open-base/core/database/schema/company/organization/organization"
import { sql } from "drizzle-orm"
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { companyOrganizations } from "@open-base/core/database/schema/company/revision"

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
      sql`${table.organizationId} = ${sql.raw(`'${CompanyOrganizationIdValue.DEFAULT}'`)}`,
    ),
    check("company_org_binding_time", sql`${table.recordedAt} >= 0`),
  ],
)
