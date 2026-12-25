import { sql, type SQL } from "drizzle-orm"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyDaySql } from "@open-base/core/company/revision/interface/queries/company-day-sql"

type Props = Readonly<{
  businessDate: string
}>

/** businessDate の会社営業日に在籍する従業員の名簿を CTE `app_directory` で返す。名簿の閲覧資格と会社範囲は呼出側で検査する。 */
export class ActiveEmployeeNames {
  execute(props: Props): SQL {
    return sql`${new CompanyDaySql().execute({ date: props.businessDate })}, app_directory AS (
 SELECT ${CompanyOrganizationIdValue.DEFAULT} AS organization_id, id, name AS official_name
 FROM day_employees WHERE status='active'
 ) `
  }
}
