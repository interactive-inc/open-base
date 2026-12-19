import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core"
import { sql } from "drizzle-orm"
import { companyOrganizations } from "@open-base/core/database/schema/company/revision/journal"

export const companyWorkforceConnectionCompletions = sqliteTable(
  "company_workforce_connection_completions",
  {
    id: text("id")
      .primaryKey()
      .notNull()
      .default(
        sql`(lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))))`,
      ),
    organizationId: text("organization_id")
      .notNull()
      .unique()
      .references(() => companyOrganizations.id, { onDelete: "restrict" }),
    commandId: text("command_id").notNull().unique(),
    actorAccountId: text("actor_account_id").notNull(),
    reason: text("reason").notNull(),
    employeeCount: integer("employee_count").notNull(),
    employmentCount: integer("employment_count").notNull(),
    completedAt: integer("completed_at").notNull(),
  },
)
