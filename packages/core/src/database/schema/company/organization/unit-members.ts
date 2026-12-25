import { companyUnits } from "@open-base/core/database/schema/company/revision/today"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"

/** チームの一員。部署の一員は発令で決まるので、ここに置かない。 */
export const companyUnitMembers = sqliteTable(
  "company_unit_members",
  {
    unitId: text("unit_id")
      .notNull()
      .references(() => companyUnits.id),
    accountId: text("account_id").notNull(),
    role: text("role", { enum: ["owner", "member"] }).notNull(),
    /** この人の記録の既定の置き場。一人に一つ。 */
    recordsByDefault: integer("records_by_default", { mode: "boolean" }).notNull().default(false),
    addedAt: text("added_at").notNull(),
    addedByAccountId: text("added_by_account_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.unitId, table.accountId] }),
    index("company_unit_members_account").on(table.accountId),
    uniqueIndex("company_unit_members_one_default")
      .on(table.accountId)
      .where(sql`${table.recordsByDefault} = 1`),
    check("company_unit_members_account_length", sql`length(${table.accountId}) BETWEEN 1 AND 256`),
    check("company_unit_members_role", sql`${table.role} IN ('owner', 'member')`),
    check("company_unit_members_default", sql`${table.recordsByDefault} IN (0, 1)`),
  ],
)
