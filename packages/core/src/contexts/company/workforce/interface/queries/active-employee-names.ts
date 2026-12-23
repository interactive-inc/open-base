import { sql, type SQL } from "drizzle-orm"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"

type Props = Readonly<{
  businessDate: string
}>

/** businessDate の会社営業日に在籍する従業員の名簿を CTE `app_directory` で返す。名簿の閲覧資格と会社範囲は呼出側で検査する。 */
export class ActiveEmployeeNames {
  execute(props: Props): SQL {
    return sql`${CompanyEmployeeDirectory.currentPeriodsSql({ businessDate: props.businessDate })}, app_directory AS (
 SELECT binding.organization_id, employee.id, employee.official_name
 FROM current_employees employee
 JOIN current_employment job ON job.employee_id=employee.id AND job.is_valid=1 AND job.status='ACTIVE'
 JOIN company_workforce_resource_bindings binding ON binding.employee_id=employee.id AND binding.resource_type='employee'
 ) `
  }
}
