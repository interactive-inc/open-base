import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type Props = Readonly<{ employeeId: EmployeeId }>

type EmployeeOrganizationUnit = Readonly<{
  code: string
  name: string
  assignmentType: "primary" | "concurrent"
}>

/** 一人の従業員が今日所属する部署を、主務を先に、続けてコードの順で返す。 */
export class ReadEmployeeOrganizationUnits {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<ReadonlyArray<EmployeeOrganizationUnit> | CompanyUnavailableError> {
    return new ReadCompanyDay(this.c).execute<EmployeeOrganizationUnit>({
      employees: sql`SELECT ${props.employeeId} AS id`,
      selection: sql`SELECT unit.code, unit.name, assignment.type AS assignmentType
        FROM day_assignments AS assignment JOIN day_units AS unit ON unit.id = assignment.unit_id
        WHERE unit.kind <> 'COMPANY' ORDER BY assignment.type = 'primary' DESC, unit.code`,
    })
  }
}
