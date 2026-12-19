import { employmentChanges } from "@/database/statements/company/employment/employment-changes"
import { lifecycleChanges } from "@/database/statements/company/personnel/lifecycle-changes"

type Context = D1Database

/** 確認済みの初期期間の補正を、人事発令と新しい期間版として接続と同時に保存する。 */
export class EmployeeResourceAdoptionTerminationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(payload: string): ReadonlyArray<D1PreparedStatement> {
    return [
      this.c
        .prepare(`SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM json_each(?1) AS employee
        WHERE json_type(employee.value, '$.termination') = 'object' AND NOT EXISTS (
          SELECT 1 FROM company_personnel_actions AS original
          WHERE original.id = json_extract(employee.value, '$.termination.previousActionId')
            AND original.employee_id = json_extract(employee.value, '$.employeeId')
            AND original.kind = 'initial_state'
        )
      ) THEN 1 ELSE json_extract('', '$') END`)
        .bind(payload),
      lifecycleChanges.prepareRecordTermination(this.c).bind(payload),
      employmentChanges.prepareEndEmploymentPeriod(this.c).bind(payload),
      lifecycleChanges.prepareEndEmployeeStatus(this.c).bind(payload),
      lifecycleChanges.prepareAdvanceTerminationRevision(this.c).bind(payload),
      this.c
        .prepare(`SELECT CASE WHEN changes() = (
        SELECT count(*) FROM json_each(?1) WHERE json_type(value, '$.termination') = 'object'
      ) THEN 1 ELSE json_extract('', '$') END`)
        .bind(payload),
    ]
  }
}
