import { sql, type SQL } from "drizzle-orm"
import { CompanyDaySql } from "@open-base/core/company/revision/interface/queries/company-day-sql"

type Props = Readonly<{
  businessDate: string
  emails: readonly string[]
}>

/**
 * 渡したメールアドレスのどれかを、businessDate の会社営業日に在籍する従業員（休職を含む）が持つかの条件。大小は区別
 * しない。渡すメールアドレスは小文字にそろえておく。退職した従業員と入社前の従業員は含めない。
 */
export class EmployeeHoldsEmailSql {
  execute(props: Props): SQL {
    return sql`EXISTS (${new CompanyDaySql().execute({ date: props.businessDate })}
    SELECT 1 FROM day_employees WHERE status IN ('active', 'leave')
      AND lower(email) IN (SELECT value FROM json_each(${JSON.stringify(props.emails)})))`
  }
}
