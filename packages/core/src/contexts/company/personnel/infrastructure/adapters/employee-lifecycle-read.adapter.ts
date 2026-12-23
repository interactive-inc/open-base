import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { CompanyEmploymentStateSql } from "@open-base/core/company/employment/interface/queries/company-employment-state-sql"
import {
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { EmployeeLifecycleStateValue } from "@open-base/core/company/personnel/domain/values/employee-lifecycle-state.value"

type EmployeeRow = {
  id: EmployeeId
  code: string
  employee_revision: number
  organization_revision: number
}

type EmploymentRow = {
  period_id: string
  employee_id: EmployeeId
  starts_on: string
  ends_on: string | null
}

type StatusRow = EmploymentRow & {
  employment_period_id: string
  status: "active" | "leave"
}

type AssignmentRow = EmploymentRow & {
  employment_period_id: EmploymentId
  organization_unit_id: OrganizationUnitId
  department_code: string
  department_name: string
  assignment_type: "primary" | "concurrent"
  position_title: string | null
  manager_employee_id: EmployeeId | null
  manager_employee_code: string | null
}

type ResponsibilityRow = {
  period_id: WorkforcePeriodId
  employment_period_id: EmploymentId
  employee_id: EmployeeId
  organization_unit_id: OrganizationUnitId
  department_code: string
  starts_on: string
  ends_on: string | null
}

function contains(row: { starts_on: string; ends_on: string | null }, asOf: string): boolean {
  return row.starts_on <= asOf && (row.ends_on === null || asOf < row.ends_on)
}

export class EmployeeLifecycleReadAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findStatesAt(
    employeeIds: ReadonlyArray<EmployeeId>,
    asOf: string,
  ): Promise<ReadonlyMap<EmployeeId, EmployeeLifecycleStateValue> | CompanyOperationError> {
    const ids = [...new Set(employeeIds)]

    if (ids.length === 0) {
      return new Map()
    }

    const idList = sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )

    try {
      const results2 = await Promise.all([
        toD1Statement(
          this.c.env.DB,
          sql`${new CompanyEmploymentStateSql().execute({ businessDate: asOf })} SELECT employee.id, employee.employee_code AS code,
                      COALESCE(revision.revision, 0) AS employee_revision,
                      COALESCE((SELECT revision FROM company_organization_lifecycle_states WHERE id = 1), 0)
                        AS organization_revision
               FROM current_employees AS employee
               LEFT JOIN company_employee_lifecycle_revisions AS revision
                 ON revision.employee_id = employee.id
               WHERE employee.id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
        ).all<EmployeeRow>(),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.period_id, current.employee_id, current.starts_on, current.ends_on
               FROM company_employment_period_versions AS current
               WHERE current.employee_id IN (${idList})
                 AND current.revision = (
                   SELECT MAX(candidate.revision)
                   FROM company_employment_period_versions AS candidate
                   WHERE candidate.period_id = current.period_id
                 )
                 AND current.is_void = 0`,
        ).all<EmploymentRow>(),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.period_id, current.employment_period_id, current.employee_id,
                      current.status, current.starts_on, current.ends_on
               FROM company_employee_status_period_versions AS current
               WHERE current.employee_id IN (${idList})
                 AND current.revision = (
                   SELECT MAX(candidate.revision)
                   FROM company_employee_status_period_versions AS candidate
                   WHERE candidate.period_id = current.period_id
                 )
                 AND current.is_void = 0`,
        ).all<StatusRow>(),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.period_id, current.employment_id AS employment_period_id,
                      current.employee_id, current.organization_unit_id,
                      (
                        SELECT unit.code
                        FROM company_organization_unit_period_versions AS unit
                        WHERE unit.organization_unit_id = current.organization_unit_id
                          AND unit.is_void = 0
                          AND unit.starts_on <= current.starts_on
                          AND (unit.ends_on IS NULL OR current.starts_on < unit.ends_on)
                          AND unit.revision = (
                            SELECT MAX(candidate.revision)
                            FROM company_organization_unit_period_versions AS candidate
                            WHERE candidate.period_id = unit.period_id
                          )
                        ORDER BY unit.starts_on DESC, unit.period_id DESC
                        LIMIT 1
                      ) AS department_code,
                      (
                        SELECT unit.official_name
                        FROM company_organization_unit_period_versions AS unit
                        WHERE unit.organization_unit_id = current.organization_unit_id
                          AND unit.is_void = 0
                          AND unit.starts_on <= current.starts_on
                          AND (unit.ends_on IS NULL OR current.starts_on < unit.ends_on)
                          AND unit.revision = (
                            SELECT MAX(candidate.revision)
                            FROM company_organization_unit_period_versions AS candidate
                            WHERE candidate.period_id = unit.period_id
                          )
                        ORDER BY unit.starts_on DESC, unit.period_id DESC
                        LIMIT 1
                      ) AS department_name,
                      CASE current.assignment_type
                        WHEN 'PRIMARY' THEN 'primary'
                        ELSE 'concurrent'
                      END AS assignment_type,
                      current.position_title,
                      current.manager_employee_id, manager.employee_code AS manager_employee_code,
                      current.starts_on, current.ends_on
               FROM company_organization_assignment_period_versions AS current
               LEFT JOIN company_employees AS manager ON manager.id = current.manager_employee_id
               WHERE current.employee_id IN (${idList})
                 AND current.revision = (
                   SELECT MAX(candidate.revision)
                   FROM company_organization_assignment_period_versions AS candidate
                   WHERE candidate.period_id = current.period_id
                 )
                 AND current.is_void = 0`,
        ).all<AssignmentRow>(),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.period_id, current.employment_id AS employment_period_id,
                      current.employee_id, current.organization_unit_id,
                      (
                        SELECT unit.code
                        FROM company_organization_unit_period_versions AS unit
                        WHERE unit.organization_unit_id = current.organization_unit_id
                          AND unit.is_void = 0
                          AND unit.starts_on <= current.starts_on
                          AND (unit.ends_on IS NULL OR current.starts_on < unit.ends_on)
                          AND unit.revision = (
                            SELECT MAX(candidate.revision)
                            FROM company_organization_unit_period_versions AS candidate
                            WHERE candidate.period_id = unit.period_id
                          )
                        ORDER BY unit.starts_on DESC, unit.period_id DESC
                        LIMIT 1
                      ) AS department_code,
                      current.starts_on, current.ends_on
               FROM company_organization_responsibility_period_versions AS current
               WHERE current.employee_id IN (${idList})
                 AND current.responsibility_type = 'MANAGER'
                 AND current.revision = (
                   SELECT MAX(candidate.revision)
                   FROM company_organization_responsibility_period_versions AS candidate
                   WHERE candidate.period_id = current.period_id
                 )
                 AND current.is_void = 0`,
        ).all<ResponsibilityRow>(),
      ])

      const employeeRows = results2[0]
      const employmentRows = results2[1]
      const statusRows = results2[2]
      const assignmentRows = results2[3]
      const responsibilityRows = results2[4]
      const states = new Map<EmployeeId, EmployeeLifecycleStateValue>()

      for (const employee of employeeRows.results) {
        const employments = employmentRows.results.filter((row) => row.employee_id === employee.id)
        const employment = employments.find((row) => contains(row, asOf))

        const status =
          employment === undefined
            ? employments.some((row) => row.starts_on < asOf)
              ? "retired"
              : employments.some((row) => row.starts_on > asOf)
                ? "prehire"
                : "retired"
            : (statusRows.results.find(
                (row) =>
                  row.employee_id === employee.id &&
                  row.employment_period_id === employment.period_id &&
                  contains(row, asOf),
              )?.status ?? "active")

        const assignments = assignmentRows.results
          .filter(
            (row) =>
              row.employee_id === employee.id &&
              row.employment_period_id === employment?.period_id &&
              contains(row, asOf),
          )
          .map((row) => ({
            periodId: WorkforceIdValue.restoreOpaque("period", row.period_id),
            employmentPeriodId: WorkforceIdValue.restoreOpaque(
              "employment",
              row.employment_period_id,
            ),
            organizationUnitId: WorkforceIdValue.restoreOpaque(
              "organization_unit",
              row.organization_unit_id,
            ),
            departmentCode: row.department_code,
            departmentName: row.department_name,
            assignmentType: row.assignment_type,
            positionTitle: row.position_title,
            managerEmployeeId: row.manager_employee_id,
            managerEmployeeCode: row.manager_employee_code,
            startsOn: row.starts_on,
            endsOn: row.ends_on,
          }))
          .sort(
            (left, right) =>
              left.departmentCode.localeCompare(right.departmentCode) ||
              left.periodId.localeCompare(right.periodId),
          )

        states.set(
          employee.id,
          new EmployeeLifecycleStateValue({
            employeeId: employee.id,
            employeeCode: employee.code,
            asOf,
            status,
            employmentPeriodId:
              employment === undefined
                ? null
                : WorkforceIdValue.restoreOpaque("employment", employment.period_id),
            primaryAssignment:
              assignments.find((assignment) => assignment.assignmentType === "primary") ?? null,
            concurrentAssignments: assignments.filter(
              (assignment) => assignment.assignmentType === "concurrent",
            ),
            responsibilities: responsibilityRows.results
              .filter((row) => row.employee_id === employee.id && contains(row, asOf))
              .map((row) => ({
                periodId: WorkforceIdValue.restoreOpaque("period", row.period_id),
                employmentPeriodId: WorkforceIdValue.restoreOpaque(
                  "employment",
                  row.employment_period_id,
                ),
                organizationUnitId: WorkforceIdValue.restoreOpaque(
                  "organization_unit",
                  row.organization_unit_id,
                ),
                departmentCode: row.department_code,
                startsOn: row.starts_on,
                endsOn: row.ends_on,
              }))
              .sort((left, right) => left.periodId.localeCompare(right.periodId)),
            responsibilityDepartmentCodes: responsibilityRows.results
              .filter((row) => row.employee_id === employee.id && contains(row, asOf))
              .map((row) => row.department_code)
              .sort(),
            employeeRevision: employee.employee_revision,
            organizationRevision: employee.organization_revision,
          }),
        )
      }

      return states
    } catch (cause) {
      return new CompanyUnexpectedError("基準日現在の人事状態を取得できません", { cause })
    }
  }
}
