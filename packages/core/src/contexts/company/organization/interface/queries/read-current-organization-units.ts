import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type CurrentOrganizationUnit = Readonly<{
  id: OrganizationUnitId
  code: string
  name: string
  parentCode: string | null
  managerEmployeeCode: string | null
  memberCount: number
  organizationRevision: number
  asOf: string
}>

/**
 * 今日ある部署を、コードの順で返す。会社そのものを表す単位は含めず、その直下の部署は親を持たない。
 * 責任者は、社員番号を持つ在籍か休職の人がちょうど一人のときだけ返す。
 */
export class ReadCurrentOrganizationUnits {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(): Promise<ReadonlyArray<CurrentOrganizationUnit> | CompanyUnavailableError> {
    return new ReadCompanyDay(this.c).execute<CurrentOrganizationUnit>({
      selection: sql`, numbered AS (
          SELECT id, code FROM day_employees WHERE code IS NOT NULL AND status IN ('active', 'leave')
        ),
        managers AS (
          SELECT holder.unit_id, min(employee.code) AS code
          FROM day_unit_managers AS holder JOIN numbered AS employee ON employee.id = holder.employee_id
          GROUP BY holder.unit_id HAVING count(*) = 1
        ),
        members AS (
          SELECT assignment.unit_id, count(DISTINCT assignment.employee_id) AS total
          FROM day_assignments AS assignment JOIN numbered AS employee ON employee.id = assignment.employee_id
          GROUP BY assignment.unit_id
        )
        SELECT unit.id, unit.code, unit.name, parent.code AS parentCode, manager.code AS managerEmployeeCode,
          coalesce(member.total, 0) AS memberCount,
          coalesce((SELECT revision FROM company_organization_lifecycle_states WHERE id = 1), 0)
            AS organizationRevision,
          (SELECT date FROM asked) AS asOf
        FROM day_units AS unit
        LEFT JOIN day_units AS parent ON parent.id = unit.parent_id AND parent.kind <> 'COMPANY'
        LEFT JOIN managers AS manager ON manager.unit_id = unit.id
        LEFT JOIN members AS member ON member.unit_id = unit.id
        WHERE unit.kind <> 'COMPANY' ORDER BY unit.code`,
    })
  }
}
