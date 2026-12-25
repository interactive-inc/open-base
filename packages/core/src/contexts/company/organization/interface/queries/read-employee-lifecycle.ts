import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import type { PersonnelActionId } from "@open-base/core/company/kernel/domain/values/personnel-action-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import {
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { sql } from "drizzle-orm"
import { CompanyEmployeeProfileSql } from "@open-base/core/company/workforce/interface/queries/company-employee-profile-sql"
import { organizationLifecycleState } from "@open-base/core/database/schema/company/organization/lifecycle"
import {
  organizationAssignmentPeriodVersions,
  organizationResponsibilityPeriodVersions,
  organizationUnitPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"

type EmploymentRow = {
  period_id: string
  revision: number
  employee_id: EmployeeId
  starts_on: string
  ends_on: string | null
  is_void: number
  recorded_by_action_id: PersonnelActionId
  recorded_at: number
}

type StatusRow = EmploymentRow & {
  employment_period_id: string
  status: "active" | "leave"
}

type AssignmentRow = EmploymentRow & {
  employment_id: EmploymentId
  organization_unit_id: string
  organization_unit_code: string
  assignment_type: "PRIMARY" | "CONCURRENT"
  position_title: string | null
  manager_employee_id: EmployeeId | null
}

type ResponsibilityRow = Omit<EmploymentRow, "employee_id"> & {
  employment_id: EmploymentId
  organization_unit_id: string
  organization_unit_code: string
  responsibility_type: string
  employee_id: EmployeeId
}

const employmentSelect = sql`
  SELECT period_id, revision, employee_id, starts_on, ends_on, is_void,
         recorded_by_action_id, recorded_at
  FROM company_employment_period_versions AS current
  WHERE current.revision = (
    SELECT MAX(candidate.revision)
    FROM company_employment_period_versions AS candidate
    WHERE candidate.period_id = current.period_id
  ) AND current.is_void = 0`

const statusSelect = sql`
  SELECT period_id, revision, employment_period_id, employee_id, status, starts_on,
         ends_on, is_void, recorded_by_action_id, recorded_at
  FROM company_employee_status_period_versions AS current
  WHERE current.revision = (
    SELECT MAX(candidate.revision)
    FROM company_employee_status_period_versions AS candidate
    WHERE candidate.period_id = current.period_id
  ) AND current.is_void = 0`

const assignmentSelect = sql`
  SELECT period_id, revision, employment_id, employee_id, organization_unit_id,
         (
           SELECT unit.code
           FROM ${organizationUnitPeriodVersions} AS unit
           WHERE unit.organization_unit_id = current.organization_unit_id
             AND unit.is_void = 0
             AND unit.starts_on <= current.starts_on
             AND (unit.ends_on IS NULL OR current.starts_on < unit.ends_on)
             AND unit.revision = (
               SELECT MAX(candidate.revision)
               FROM ${organizationUnitPeriodVersions} AS candidate
               WHERE candidate.period_id = unit.period_id
             )
           ORDER BY unit.starts_on DESC, unit.period_id DESC
           LIMIT 1
         ) AS organization_unit_code,
         assignment_type, position_title, manager_employee_id, starts_on, ends_on,
         is_void, recorded_by_action_id, recorded_at
  FROM ${organizationAssignmentPeriodVersions} AS current
  WHERE current.revision = (
    SELECT MAX(candidate.revision)
    FROM ${organizationAssignmentPeriodVersions} AS candidate
    WHERE candidate.period_id = current.period_id
  ) AND current.is_void = 0`

const responsibilitySelect = sql`
  SELECT period_id, revision, employment_id, employee_id, organization_unit_id,
         (
           SELECT unit.code
           FROM ${organizationUnitPeriodVersions} AS unit
           WHERE unit.organization_unit_id = current.organization_unit_id
             AND unit.is_void = 0
             AND unit.starts_on <= current.starts_on
             AND (unit.ends_on IS NULL OR current.starts_on < unit.ends_on)
             AND unit.revision = (
               SELECT MAX(candidate.revision)
               FROM ${organizationUnitPeriodVersions} AS candidate
               WHERE candidate.period_id = unit.period_id
             )
           ORDER BY unit.starts_on DESC, unit.period_id DESC
           LIMIT 1
         ) AS organization_unit_code,
         responsibility_type,
         starts_on, ends_on, is_void, recorded_by_action_id, recorded_at
  FROM ${organizationResponsibilityPeriodVersions} AS current
  WHERE current.revision = (
    SELECT MAX(candidate.revision)
    FROM ${organizationResponsibilityPeriodVersions} AS candidate
    WHERE candidate.period_id = current.period_id
  ) AND current.is_void = 0`

export class ReadEmployeeLifecycle {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async loadSchedule(employeeId: EmployeeId): Promise<LifecycleSchedule | CompanyOperationError> {
    try {
      const db = this.c.env.DB

      const results2 = await Promise.all([
        toD1Statement(
          db,
          sql`${employmentSelect} AND current.employee_id = ${employeeId} ORDER BY starts_on, period_id`,
        ).all<EmploymentRow>(),
        toD1Statement(
          db,
          sql`${statusSelect} AND current.employee_id = ${employeeId} ORDER BY starts_on, period_id`,
        ).all<StatusRow>(),
        toD1Statement(
          db,
          sql`${assignmentSelect} AND current.employee_id = ${employeeId} ORDER BY starts_on, period_id`,
        ).all<AssignmentRow>(),
        toD1Statement(
          db,
          sql`${responsibilitySelect} AND current.employee_id = ${employeeId} ORDER BY starts_on, period_id`,
        ).all<ResponsibilityRow>(),
      ])

      const employments = results2[0]
      const statuses = results2[1]
      const assignments = results2[2]
      const responsibilities = results2[3]

      return {
        employments: employments.results.map(ReadEmployeeLifecycle.toEmployment),
        statuses: statuses.results.map(ReadEmployeeLifecycle.toStatus),
        assignments: assignments.results.map(ReadEmployeeLifecycle.toAssignment),
        responsibilities: responsibilities.results.map(ReadEmployeeLifecycle.toResponsibility),
      }
    } catch (cause) {
      return ReadEmployeeLifecycle.repositoryError(cause)
    }
  }

  async loadOrganizationSchedules(): Promise<
    ReadonlyArray<LifecycleSchedule> | CompanyOperationError
  > {
    try {
      const db = this.c.env.DB

      const results2 = await Promise.all([
        toD1Statement(
          db,
          sql`${employmentSelect} ORDER BY employee_id, starts_on, period_id`,
        ).all<EmploymentRow>(),
        toD1Statement(
          db,
          sql`${statusSelect} ORDER BY employee_id, starts_on, period_id`,
        ).all<StatusRow>(),
        toD1Statement(
          db,
          sql`${assignmentSelect} ORDER BY employee_id, starts_on, period_id`,
        ).all<AssignmentRow>(),
        toD1Statement(
          db,
          sql`${responsibilitySelect} ORDER BY employee_id, starts_on, period_id`,
        ).all<ResponsibilityRow>(),
      ])

      const employments = results2[0]
      const statuses = results2[1]
      const assignments = results2[2]
      const responsibilities = results2[3]

      const employeeIds = new Set<EmployeeId>([
        ...employments.results.map((row) => row.employee_id),
        ...statuses.results.map((row) => row.employee_id),
        ...assignments.results.map((row) => row.employee_id),
        ...responsibilities.results.map((row) => row.employee_id),
      ])

      return [...employeeIds]
        .sort((left, right) => left.localeCompare(right))
        .map((employeeId) => ({
          employments: employments.results
            .filter((row) => row.employee_id === employeeId)
            .map(ReadEmployeeLifecycle.toEmployment),
          statuses: statuses.results
            .filter((row) => row.employee_id === employeeId)
            .map(ReadEmployeeLifecycle.toStatus),
          assignments: assignments.results
            .filter((row) => row.employee_id === employeeId)
            .map(ReadEmployeeLifecycle.toAssignment),
          responsibilities: responsibilities.results
            .filter((row) => row.employee_id === employeeId)
            .map(ReadEmployeeLifecycle.toResponsibility),
        }))
    } catch (cause) {
      return ReadEmployeeLifecycle.repositoryError(cause)
    }
  }

  async loadRevisions(
    employeeId: EmployeeId,
  ): Promise<{ employeeRevision: number; organizationRevision: number } | CompanyOperationError> {
    try {
      const results = await Promise.all([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = ${employeeId}`,
        ).first<number>("revision"),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision FROM ${organizationLifecycleState} WHERE id = 1`,
        ).first<number>("revision"),
      ])

      const employeeRevision = results[0]
      const organizationRevision = results[1]

      return {
        employeeRevision: employeeRevision ?? 0,
        organizationRevision: organizationRevision ?? 0,
      }
    } catch (cause) {
      return ReadEmployeeLifecycle.repositoryError(cause)
    }
  }

  async loadReferences(asOf: CalendarDate): Promise<
    | {
        departments: ReadonlyArray<OrganizationUnitPeriodValue>
        employees: ReadonlyArray<Readonly<{ id: EmployeeId; code: string }>>
      }
    | CompanyOperationError
  > {
    try {
      const results2 = await Promise.all([
        new ReadOrganizationUnits(this.c).readSnapshot(asOf),
        toD1Statement(
          this.c.env.DB,
          sql`${new CompanyEmployeeProfileSql().execute({ businessDate: asOf })}
           SELECT id, employee_code AS code FROM employee_profiles WHERE employee_code IS NOT NULL ORDER BY id`,
        ).all<{
          id: EmployeeId
          code: string
        }>(),
      ])

      const departments = results2[0]
      const employees = results2[1]

      if (!departments.ok) {
        return ReadEmployeeLifecycle.repositoryError(departments.cause)
      }

      if (!employees.success) {
        return ReadEmployeeLifecycle.repositoryError(new Error("employee references unavailable"))
      }

      return {
        departments: departments.snapshot.units,
        employees: employees.results,
      }
    } catch (cause) {
      return ReadEmployeeLifecycle.repositoryError(cause)
    }
  }

  private static toEmployment(
    this: void,
    row: EmploymentRow,
  ): LifecycleSchedule["employments"][number] {
    return {
      periodId: row.period_id,
      revision: row.revision,
      employeeId: row.employee_id,
      employmentId: WorkforceIdValue.restore("employment", row.period_id),
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      isVoid: row.is_void === 1,
      recordedByActionId: row.recorded_by_action_id,
      recordedAt: row.recorded_at,
    }
  }

  private static toStatus(this: void, row: StatusRow): LifecycleSchedule["statuses"][number] {
    return {
      ...ReadEmployeeLifecycle.toEmployment(row),
      employmentPeriodId: WorkforceIdValue.restore("employment", row.employment_period_id),
      status: row.status,
    }
  }

  private static toAssignment(
    this: void,
    row: AssignmentRow,
  ): LifecycleSchedule["assignments"][number] {
    return {
      ...ReadEmployeeLifecycle.toEmployment(row),
      employmentPeriodId: row.employment_id,
      organizationUnitId: WorkforceIdValue.restore("organization_unit", row.organization_unit_id),
      departmentCode: row.organization_unit_code,
      assignmentType: row.assignment_type === "PRIMARY" ? "primary" : "concurrent",
      positionTitle: row.position_title,
      managerEmployeeId: row.manager_employee_id,
    }
  }

  private static toResponsibility(
    this: void,
    row: ResponsibilityRow,
  ): LifecycleSchedule["responsibilities"][number] {
    return {
      periodId: row.period_id,
      revision: row.revision,
      employmentId: row.employment_id,
      organizationUnitId: WorkforceIdValue.restore("organization_unit", row.organization_unit_id),
      departmentCode: row.organization_unit_code,
      responsibilityType:
        row.responsibility_type === "MANAGER"
          ? "department_manager"
          : new WorkforceResponsibilityTypeValue({ type: row.responsibility_type }).type,
      employeeId: row.employee_id,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      isVoid: row.is_void === 1,
      recordedByActionId: row.recorded_by_action_id,
      recordedAt: row.recorded_at,
    }
  }

  private static repositoryError(cause: unknown): CompanyOperationError {
    return new CompanyUnexpectedError("人事ライフサイクルの読み取りに失敗しました", { cause })
  }
}
