import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  /** 従業員の識別子か社員番号。両方に当たるときは識別子を使う。 */
  employee: string
}>

type ReportingLineNode = Readonly<{
  id: EmployeeId
  code: string | null
  name: string
  organizationUnitCode: string | null
  position: string | null
  /** 何段上か。同じ人に複数の道で届くときは、近い方を使う。 */
  depth: number
  managerEmployeeIds: ReadonlyArray<EmployeeId>
}>

/** 一人の従業員から今日の上長を順にたどり、届く人を近い順に返す。在籍か休職の人が見つからなければ null。 */
export class ReadReportingLine {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<ReadonlyArray<ReportingLineNode> | null | CompanyUnavailableError> {
    const rows = await new ReadCompanyDay(this.c).execute<
      Omit<ReportingLineNode, "depth" | "managerEmployeeIds"> & Readonly<{ managers: string }>
    >({
      selection: sql`, present AS MATERIALIZED (
          SELECT id, code, name FROM day_employees WHERE status IN ('active', 'leave')
        ),
        managers AS MATERIALIZED (
          SELECT DISTINCT line.employee_id, line.manager_employee_id AS id
          FROM day_reporting_lines AS line JOIN present AS manager ON manager.id = line.manager_employee_id
        ),
        reached AS (
          SELECT * FROM (
            SELECT id FROM present WHERE ${props.employee} IN (id, code) ORDER BY id = ${props.employee} DESC LIMIT 1
          )
          UNION
          SELECT manager.id FROM reached JOIN managers AS manager ON manager.employee_id = reached.id
        )
        SELECT employee.id, employee.code, employee.name, unit.code AS organizationUnitCode, assignment.position,
          (SELECT json_group_array(id) FROM managers WHERE employee_id = employee.id) AS managers
        FROM reached JOIN present AS employee ON employee.id = reached.id
        LEFT JOIN day_assignments AS assignment
          ON assignment.employee_id = employee.id AND assignment.type = 'primary'
        LEFT JOIN day_units AS unit ON unit.id = assignment.unit_id`,
    })

    if (rows instanceof Error) {
      return rows
    }

    const start =
      rows.find((row) => row.id === props.employee) ??
      rows.find((row) => row.code === props.employee)

    if (start === undefined) {
      return null
    }

    const people = new Map(rows.map((row) => [row.id, row]))
    const depths = new Map([[start.id, 0]])
    const nodes: ReportingLineNode[] = []

    // Map は足した順にたどるので、たどりながら上長を足すと、近い人から順に並ぶ。
    for (const step of depths) {
      const person = people.get(step[0])

      if (person === undefined) {
        continue
      }

      const managerEmployeeIds: ReadonlyArray<EmployeeId> = JSON.parse(person.managers).toSorted()

      nodes.push({ ...person, depth: step[1], managerEmployeeIds })

      for (const id of managerEmployeeIds) {
        depths.set(id, depths.get(id) ?? step[1] + 1)
      }
    }

    return nodes
  }
}
