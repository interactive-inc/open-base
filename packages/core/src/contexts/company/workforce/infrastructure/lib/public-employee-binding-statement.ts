import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { companyWorkforceResourceBindings } from "@open-base/core/database/schema/company/workforce/resource-bindings"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"
import { sql } from "drizzle-orm"

/**
 * 公開束縛が欠けた従業員の有無を読む1文。呼び出し側の読取と同じbatchの先頭に置き、
 * 別の往復を増やさずに同じ時点の状態で検査する。結果は checkPublicEmployeeBindings で判定する。
 */
export function publicEmployeeBindingStatement(database: D1Database): D1PreparedStatement {
  return toD1Statement(
    database,
    sql`SELECT 1 AS missing FROM ${employees} AS employee
    WHERE NOT EXISTS (
      SELECT 1 FROM ${companyWorkforceResourceBindings} AS binding
      WHERE binding.resource_type = 'employee' AND binding.employee_id = employee.id
    )
    LIMIT 1`,
  )
}
