import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import { sql } from "drizzle-orm"

type Props = Readonly<{ organizationUnitCode: string }>

/**
 * 部署に所属する（主務と兼務）在籍中と休職中の従業員を、会社の営業日の状態から返す。
 * 下位の部署は含まない。部署が無ければ空の配列を返す。
 */
export class ReadOrganizationUnitEmployeeIds {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyArray<EmployeeId> | CompanyUnavailableError> {
    const employees = await new ReadCompanyDay(this.c).execute<{ id: EmployeeId }>({
      selection: sql`SELECT DISTINCT employee_id AS id FROM day_assignments
        WHERE unit_id IN (SELECT id FROM day_units WHERE code = ${props.organizationUnitCode}) ORDER BY id`,
    })

    return employees instanceof Error ? employees : employees.map((employee) => employee.id)
  }
}
