import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"

/** Companyが所有するSystem Accountと従業員台帳の1対1対応。 */
export const accountEmployeeLinks = sqliteTable(
  "company_account_employee_links",
  {
    accountId: text("account_id")
      .primaryKey()
      .$type<AccountIdValue["value"]>()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    employeeId: text("employee_id")
      .notNull()
      .$type<EmployeeId>()
      .references(() => employees.id, { onDelete: "restrict" }),
  },
  (table) => [uniqueIndex("company_account_employee_links_employee_uniq").on(table.employeeId)],
)
