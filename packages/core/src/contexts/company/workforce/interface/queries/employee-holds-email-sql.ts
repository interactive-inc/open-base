import { sql, type SQL } from "drizzle-orm"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"
import { CompanyEmploymentStateSql } from "@open-base/core/company/employment/interface/queries/company-employment-state-sql"

type Props = Readonly<{
  businessDate: string
  emails: readonly string[]
}>

/**
 * 渡したメールアドレスのどれかを、businessDate の会社営業日に在籍する従業員（休職を含む）が持つかの条件。従業員の表の
 * メールアドレスと、公開履歴へ接続済みの従業員はその日に有効な人物の版のメールアドレスも比べる。大小は区別しない。
 * 渡すメールアドレスは小文字にそろえておく。退職した従業員と入社前の従業員は含めない。
 */
export class EmployeeHoldsEmailSql {
  execute(props: Props): SQL {
    const wanted = sql`(SELECT value FROM json_each(${JSON.stringify(props.emails)}))`

    return sql`EXISTS (${new CompanyEmploymentStateSql().execute({ businessDate: props.businessDate })}
    SELECT 1 FROM current_employment_states AS state
    JOIN ${employees} ON ${employees.id} = state.employee_id
    LEFT JOIN current_employees AS published ON published.id = state.employee_id
    WHERE lower(${employees.email}) IN ${wanted} OR lower(published.email) IN ${wanted})`
  }
}
