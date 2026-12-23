import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadWorkforceBaselineStates } from "@open-base/core/company/workforce/interface/operations/read-workforce-baseline-states"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { AttachOrganizationPeriods } from "@open-base/core/company/organization/interface/queries/attach-organization-periods"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { sql } from "drizzle-orm"
import {
  organizationAssignmentPeriodVersions,
  organizationResponsibilityPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"
import { LatestLifecycleScheduleValue } from "@open-base/core/company/workforce/domain/values/latest-lifecycle-schedule.value"

type PeriodRows = Parameters<AttachOrganizationPeriods["execute"]>[0]

/** 一人の従業員の雇用、状態、所属、責任を、保存した台帳から一つの履歴に組み立てる。 */
export class EmployeeLifecycleWorkforceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findByEmployeeId(
    employeeId: EmployeeId,
  ): Promise<
    | Readonly<{ ok: true; schedule: WorkforceScheduleValue | null }>
    | Readonly<{ ok: false; cause: unknown }>
  > {
    try {
      const exists = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id FROM company_employees WHERE id = ${employeeId}`,
      ).first<string>("id")

      if (exists === null) {
        return { ok: true, schedule: null }
      }

      const source = await new ReadEmployeeLifecycle(this.c).loadSchedule(employeeId)

      if (source instanceof CompanyOperationError) {
        return { ok: false, cause: source }
      }

      const results2 = await Promise.all([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT period_id AS periodId, revision, employment_id AS employmentId,
                  employee_id AS employeeId, organization_unit_id AS organizationUnitId,
                  assignment_type AS assignmentType, position_title AS positionTitle,
                  manager_employee_id AS managerEmployeeId, starts_on AS startsOn,
                  ends_on AS endsOn, is_void AS isVoid,
                  recorded_by_action_id AS recordedByActionId, recorded_at AS recordedAt
             FROM ${organizationAssignmentPeriodVersions}
             WHERE employee_id = ${employeeId}
             ORDER BY period_id, revision`,
        ).all<PeriodRows["assignmentRows"][number]>(),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT period_id AS periodId, revision, employment_id AS employmentId,
                  employee_id AS employeeId, organization_unit_id AS organizationUnitId,
                  responsibility_type AS responsibilityType, starts_on AS startsOn,
                  ends_on AS endsOn, is_void AS isVoid,
                  recorded_by_action_id AS recordedByActionId, recorded_at AS recordedAt
             FROM ${organizationResponsibilityPeriodVersions}
             WHERE employee_id = ${employeeId}
             ORDER BY period_id, revision`,
        ).all<PeriodRows["responsibilityRows"][number]>(),
        new ReadWorkforceBaselineStates(this.c).execute(),
      ])

      const assignments = results2[0]
      const responsibilities = results2[1]
      const baselineStates = results2[2]

      const base = new LatestLifecycleScheduleValue(source).toWorkforceSchedules()[0]

      const schedule = new WorkforceScheduleValue({
        employeeId: base?.employeeId ?? employeeId,
        baselineState: baselineStates.get(employeeId),
        employments: base?.employments ?? [],
        statuses: base?.statuses ?? [],
        assignments: [],
        responsibilities: [],
      })

      const attached = new AttachOrganizationPeriods().execute({
        schedules: [schedule],
        assignmentRows: assignments.results,
        responsibilityRows: responsibilities.results,
      })

      return { ok: true, schedule: attached[0] ?? schedule }
    } catch (cause) {
      return { ok: false, cause }
    }
  }
}
