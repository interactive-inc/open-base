import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

type BaselineRow = Readonly<{
  employee_id: EmployeeId
  event_on: string
  status: string
}>

type BaselineState = NonNullable<WorkforceScheduleValue["baselineState"]>

/** 明示済みinitial stateを、推測した雇用期間ではなく初期状態として復元する。 */
export class ReadWorkforceBaselineStates {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(): Promise<ReadonlyMap<EmployeeId, BaselineState>> {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT employee_id, event_on, json_extract(summary_json, '$.status') AS status
         FROM company_personnel_actions
         WHERE kind = 'initial_state'
         ORDER BY employee_id, recorded_at, id`,
    ).all<BaselineRow>()

    const states = new Map<EmployeeId, BaselineState>()

    for (const row of rows.results) {
      const employeeId = row.employee_id

      if (states.has(employeeId)) {
        throw new Error("employee has duplicate lifecycle baselines")
      }

      if (
        row.status !== "active" &&
        row.status !== "leave" &&
        row.status !== "retired" &&
        row.status !== "terminated"
      ) {
        throw new Error("employee lifecycle baseline status is invalid")
      }

      if (row.status === "retired" || row.status === "terminated") {
        states.set(employeeId, {
          asOf: CalendarDateValue.restore(row.event_on),
          status: "TERMINATED",
        })
      }
    }

    return states
  }
}
