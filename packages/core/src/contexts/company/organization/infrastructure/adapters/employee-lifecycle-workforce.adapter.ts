import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadWorkforceBaselineStates } from "@open-base/core/company/workforce/interface/operations/read-workforce-baseline-states"
import type {
  WorkforceLifecycleReadPort,
  WorkforceLifecycleReadPortResult,
} from "@open-base/core/company/workforce/interface/ports/lifecycle-read"
import { workforceSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"
import type { WorkforceLifecycleSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { AttachOrganizationPeriods } from "@open-base/core/company/organization/interface/queries/attach-organization-periods"
import type {
  OrgAssignmentProjectionRow,
  OrgResponsibilityProjectionRow,
} from "@open-base/core/company/organization/interface/queries/utils"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { sql } from "drizzle-orm"
import {
  organizationAssignmentPeriodVersions,
  organizationResponsibilityPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type AssignmentRow = Omit<OrgAssignmentProjectionRow, "isVoid"> & Readonly<{ isVoid: number }>
type ResponsibilityRow = Omit<OrgResponsibilityProjectionRow, "isVoid"> &
  Readonly<{ isVoid: number }>

function emptySchedule(employeeId: EmployeeId): WorkforceLifecycleSchedule {
  return {
    employeeId,
    employments: [],
    statuses: [],
    assignments: [],
    responsibilities: [],
  }
}

/** open-baseのD1 lifecycle tablesを共通Workforce Application portへ接続する。 */
export class EmployeeLifecycleWorkforceAdapter implements WorkforceLifecycleReadPort {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findByEmployeeId(employeeId: EmployeeId): Promise<WorkforceLifecycleReadPortResult> {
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
        ).all<AssignmentRow>(),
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
        ).all<ResponsibilityRow>(),
        new ReadWorkforceBaselineStates(this.c).execute(),
      ])

      const assignments = results2[0]
      const responsibilities = results2[1]
      const baselineStates = results2[2]

      const baseSchedule =
        workforceSchedule.workforceScheduleFromLifecycle([source])[0] ?? emptySchedule(employeeId)

      const schedule = new AttachOrganizationPeriods().execute({
        schedules: [
          {
            ...baseSchedule,
            baselineState: baselineStates.get(employeeId),
          },
        ],
        assignmentRows: assignments.results.map((row) => ({ ...row, isVoid: row.isVoid === 1 })),
        responsibilityRows: responsibilities.results.map((row) => ({
          ...row,
          isVoid: row.isVoid === 1,
        })),
      })[0]

      return {
        ok: true,
        schedule: schedule ?? emptySchedule(employeeId),
      }
    } catch (cause) {
      return { ok: false, cause }
    }
  }
}
