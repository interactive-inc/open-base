import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type Props = Readonly<{ organizationUnitCode: string }>

type OrganizationUnitMember = Readonly<{
  code: string
  name: string
  position: string | null
  /** その部署での上長。在籍か休職の人だけ。 */
  managers: ReadonlyArray<Readonly<{ id: EmployeeId; code: string | null }>>
}>

/** 部署に今日所属する、社員番号を持つ人を社員番号の順で返す。下位の部署は含まない。 */
export class ReadOrganizationUnitMembers {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<ReadonlyArray<OrganizationUnitMember> | CompanyUnavailableError> {
    const rows = await new ReadCompanyDay(this.c).execute<
      Omit<OrganizationUnitMember, "managers"> & Readonly<{ managers: string | null }>
    >({
      // 主務と兼務の両方があれば、max が選ぶ主務の行の役職を返す。
      selection: sql`, asked_unit AS (SELECT id FROM day_units WHERE code = ${props.organizationUnitCode}),
        members AS (
          SELECT employee_id, position, max(type) FROM day_assignments
          WHERE unit_id IN (SELECT id FROM asked_unit) GROUP BY employee_id
        ),
        managers AS (
          SELECT line.employee_id, json_group_array(json_object('id', manager.id, 'code', manager.code)) AS list
          FROM day_reporting_lines AS line JOIN day_employees AS manager
            ON manager.id = line.manager_employee_id AND manager.status IN ('active', 'leave')
          WHERE line.unit_id IN (SELECT id FROM asked_unit) GROUP BY line.employee_id
        )
        SELECT employee.code, employee.name, member.position, managers.list AS managers
        FROM members AS member
        JOIN day_employees AS employee ON employee.id = member.employee_id AND employee.code IS NOT NULL
        LEFT JOIN managers ON managers.employee_id = employee.id
        ORDER BY employee.code`,
    })

    return rows instanceof Error
      ? rows
      : rows.map((row) => ({
          ...row,
          managers: row.managers === null ? [] : JSON.parse(row.managers),
        }))
  }
}
