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
import { employees } from "@open-base/core/database/schema/company/workforce/employee"
import { companyResourceHeads } from "@open-base/core/database/schema/company/revision"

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
