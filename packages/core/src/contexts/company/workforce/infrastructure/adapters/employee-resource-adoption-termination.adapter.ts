import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { employmentChanges } from "@open-base/core/database/statements/company/employment/employment-changes"
import { lifecycleChanges } from "@open-base/core/database/statements/company/employment/lifecycle-changes"

/** 確認済みの初期期間の補正を、人事発令と新しい期間版として接続と同時に保存する。 */
export class EmployeeResourceAdoptionTerminationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(payload: string): ReadonlyArray<D1PreparedStatement> {
    return [
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM json_each(${payload}) AS employee
        WHERE json_type(employee.value, '$.termination') = 'object' AND NOT EXISTS (
          SELECT 1 FROM company_personnel_actions AS original
          WHERE original.id = json_extract(employee.value, '$.termination.previousActionId')
            AND original.employee_id = json_extract(employee.value, '$.employeeId')
            AND original.kind = 'initial_state'
        )
      ) THEN 1 ELSE json_extract('', '$') END`,
      ),
      toD1Statement(this.c.env.DB, lifecycleChanges.recordTermination(payload)),
      toD1Statement(this.c.env.DB, employmentChanges.endEmploymentPeriod(payload)),
      toD1Statement(this.c.env.DB, lifecycleChanges.endEmployeeStatus(payload)),
      toD1Statement(this.c.env.DB, lifecycleChanges.advanceTerminationRevision(payload)),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN changes() = (
        SELECT count(*) FROM json_each(${payload}) WHERE json_type(value, '$.termination') = 'object'
      ) THEN 1 ELSE json_extract('', '$') END`,
      ),
    ]
  }
}
