import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { EmployeeEntity } from "@open-base/core/company/workforce/domain/entities/employee.entity"

type FindEmployeeProps = Readonly<{ code: string; asOf?: CalendarDate }>

export class EmployeeRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(props: FindEmployeeProps): Promise<EmployeeEntity | null | Error> {
    const employee = await new CompanyEmployeeDirectory(this.c).findByCode(props.code, props.asOf)

    if (employee === null || employee instanceof Error) {
      return employee
    }

    return EmployeeEntity.restore(employee)
  }
}
