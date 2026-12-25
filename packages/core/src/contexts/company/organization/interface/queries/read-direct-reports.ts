import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type Props = Readonly<{ managerEmployeeId: EmployeeId }>

type DirectReport = Readonly<{
  id: EmployeeId
  code: string | null
  name: string
  organizationUnitName: string | null
  position: string | null
}>

/** 上長の今日の部下のうち、在籍している人を社員番号の順で返す。休職中の人は含めない。 */
export class ReadDirectReports {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyArray<DirectReport> | CompanyUnavailableError> {
    return new ReadCompanyDay(this.c).execute<DirectReport>({
      selection: sql`SELECT DISTINCT employee.id, employee.code, employee.name,
          unit.name AS organizationUnitName, assignment.position
        FROM day_reporting_lines AS line
        JOIN day_employees AS employee ON employee.id = line.employee_id AND employee.status = 'active'
        LEFT JOIN day_assignments AS assignment
          ON assignment.employee_id = employee.id AND assignment.type = 'primary'
        LEFT JOIN day_units AS unit ON unit.id = assignment.unit_id
        WHERE line.manager_employee_id = ${props.managerEmployeeId}
        ORDER BY coalesce(employee.code, employee.id)`,
    })
  }
}
