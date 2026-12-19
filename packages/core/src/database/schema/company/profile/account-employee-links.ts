import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import type { InferSelectModel } from "drizzle-orm"
import { sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-core"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"

/** Companyが所有するSystem Accountと従業員台帳の1対1対応。 */
export const accountEmployeeLinks = sqliteTable(
  "company_account_employee_links",
  {
    accountId: text("account_id")
      .primaryKey()
      .$type<AccountId>()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    employeeId: text("employee_id")
      .notNull()
      .$type<EmployeeId>()
      .references(() => employees.id, { onDelete: "restrict" }),
  },
  (table) => [uniqueIndex("company_account_employee_links_employee_uniq").on(table.employeeId)],
)

export type AccountEmployeeLinkRow = InferSelectModel<typeof accountEmployeeLinks>
