import type { Context } from "@open-base/core/lib/database/execution-context"
import { companyResourceRevisions } from "@open-base/core/database/schema/company/revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  organizationId: string
  commandIds: ReadonlyArray<string>
  employeeId: string | null
}>

/** 渡した操作のうち、人事の資源を含み、その全てがその従業員のものとは言えない操作を返す。 */
export class ReadCommandsBeyondEmployee {
  private static readonly personnelTypes = [
    "person",
    "employee",
    "employment",
    "assignment",
    "reporting-relation",
    "grade-assignment",
    "office-assignment",
    "responsibility-assignment",
    "collective-body-membership",
    "organizational-authority",
    "account-employee-link",
    "personnel-action",
  ]

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 操作の全対象を、その版が従業員本人のものかで照合する。人物は、その時点で従業員が指していた人物を本人とする。 */
  async execute(props: Props): Promise<ReadonlySet<string>> {
    const employeeId = props.employeeId

    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT r.command_id, min(coalesce(${employeeId} IS NOT NULL AND (
            (r.resource_type = 'employee' AND r.resource_id = ${employeeId})
            OR json_extract(r.attributes_json, '$.employeeId') = ${employeeId}
            OR (r.resource_type = 'responsibility-assignment'
              AND json_extract(r.attributes_json, '$.holderType') = 'employee'
              AND json_extract(r.attributes_json, '$.holderId') = ${employeeId})
            OR (r.resource_type = 'person' AND EXISTS (
              SELECT 1 FROM ${companyResourceRevisions} e
              WHERE e.organization_id = r.organization_id AND e.resource_type = 'employee'
                AND e.resource_id = ${employeeId} AND json_extract(e.attributes_json, '$.personId') = r.resource_id
                AND e.revision = (SELECT max(prior.revision) FROM ${companyResourceRevisions} prior
                  WHERE prior.organization_id = r.organization_id AND prior.resource_type = 'employee'
                    AND prior.resource_id = ${employeeId} AND prior.organization_revision <= r.organization_revision)))
          ), 0)) AS is_own
          FROM json_each(${JSON.stringify([...new Set(props.commandIds)])}) command
          JOIN ${companyResourceRevisions} r
            ON r.organization_id = ${props.organizationId} AND r.command_id = command.value
          WHERE r.resource_type IN (SELECT value FROM json_each(${JSON.stringify(ReadCommandsBeyondEmployee.personnelTypes)}))
          GROUP BY r.command_id`,
    ).all<{ command_id: string; is_own: number }>()

    return new Set(rows.results.filter((row) => row.is_own !== 1).map((row) => row.command_id))
  }
}
