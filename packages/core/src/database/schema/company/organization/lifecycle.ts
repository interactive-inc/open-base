import type { InferSelectModel } from "drizzle-orm"
import { sql } from "drizzle-orm"
import { check, integer, sqliteTable } from "drizzle-orm/sqlite-core"

export const organizationLifecycleState = sqliteTable(
  "company_organization_lifecycle_states",
  {
    id: integer("id").primaryKey(),
    revision: integer("revision").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check("organization_lifecycle_state_singleton", sql`${table.id} = 1`),
    check("organization_lifecycle_state_revision", sql`${table.revision} >= 0`),
  ],
)

export type OrganizationLifecycleStateRow = InferSelectModel<typeof organizationLifecycleState>
