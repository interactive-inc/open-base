import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"
import { ReadWorkforceBaselineStates } from "@open-base/core/company/workforce/interface/operations/read-workforce-baseline-states"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { CompanyEmployeeProfileSql } from "@open-base/core/company/workforce/interface/queries/company-employee-profile-sql"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type {
  WorkforceSnapshotReadPort,
  WorkforceSnapshotReadResult,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import { workforceSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import type { WorkforceLifecycleSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"
import { AttachOrganizationPeriods } from "@open-base/core/company/organization/interface/queries/attach-organization-periods"
import type {
  OrgAssignmentProjectionRow,
  OrgResponsibilityProjectionRow,
} from "@open-base/core/company/organization/interface/queries/utils"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { sql } from "drizzle-orm"
import {
  organizationAssignmentPeriodVersions,
  organizationResponsibilityPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type EmployeeRow = Readonly<{
  id: EmployeeId
  employeeCode: string | null
  officialName: string | null
  email: string | null
  phone: string | null
}>

type AssignmentRow = Omit<OrgAssignmentProjectionRow, "isVoid"> & Readonly<{ isVoid: number }>
type ResponsibilityRow = Omit<OrgResponsibilityProjectionRow, "isVoid"> &
  Readonly<{ isVoid: number }>

/** 既存Employee・lifecycle保存を共通の全社Workforce snapshotへ接続する。 */
export class ReadOrganizationWorkforceSnapshot implements WorkforceSnapshotReadPort {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 従業員の氏名、従業員 code、連絡先を、従業員ごとの正本から読む。規則は companyEmployeeProfileSql に従う。 */
  private async readEmployees(asOf?: CalendarDate): Promise<D1Result<EmployeeRow>> {
    const effectiveOn =
      asOf ??
      new ResolveCompanyBusinessDateService().resolve({
        now: this.c.var.now().toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })

    if (effectiveOn instanceof Error) {
      throw effectiveOn
    }

    return toD1Statement(
      this.c.env.DB,
      sql`${new CompanyEmployeeProfileSql().execute({ businessDate: effectiveOn })}
       SELECT id, employee_code AS employeeCode, official_name AS officialName, email, phone
       FROM employee_profiles
       ORDER BY id`,
    ).all<EmployeeRow>()
  }

  async readAllSnapshot(asOf?: CalendarDate): Promise<WorkforceSnapshotReadResult> {
    try {
      const loaded = await Promise.all([
        new ReadEmployeeLifecycle(this.c).loadOrganizationSchedules(),
        this.readEmployees(asOf),
        new ReadCompanyAccountEmployeeLinks(this.c).findMany({ asOf }),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT period_id AS periodId, revision, employment_id AS employmentId,
                  employee_id AS employeeId, organization_unit_id AS organizationUnitId,
                  assignment_type AS assignmentType, position_title AS positionTitle,
                  manager_employee_id AS managerEmployeeId, starts_on AS startsOn,
                  ends_on AS endsOn, is_void AS isVoid,
                  recorded_by_action_id AS recordedByActionId, recorded_at AS recordedAt
             FROM ${organizationAssignmentPeriodVersions}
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
             ORDER BY period_id, revision`,
        ).all<ResponsibilityRow>(),
        new ReadWorkforceBaselineStates(this.c).execute(),
      ])

      const sourceSchedules = loaded[0]
      const employees = loaded[1]
      const links = loaded[2]
      const assignments = loaded[3]
      const responsibilities = loaded[4]
      const baselineStates = loaded[5]

      if (sourceSchedules instanceof CompanyOperationError) {
        return { ok: false, cause: sourceSchedules }
      }

      if (links instanceof Error) {
        return { ok: false, cause: links }
      }

      const canonicalSchedules = new AttachOrganizationPeriods().execute({
        schedules: workforceSchedule.workforceScheduleFromLifecycle(sourceSchedules),
        assignmentRows: assignments.results.map((row) => ({ ...row, isVoid: row.isVoid === 1 })),
        responsibilityRows: responsibilities.results.map((row) => ({
          ...row,
          isVoid: row.isVoid === 1,
        })),
      })

      const schedules = new Map(
        canonicalSchedules.map((schedule) => [schedule.employeeId, schedule]),
      )

      const accountRows = await new SystemAccountDirectory(this.c).findMany(
        links.flatMap((link) => {
          const accountId = zAccountId.safeParse(link.accountId)

          return accountId.success ? [accountId.data] : []
        }),
      )

      if (accountRows instanceof Error) {
        return { ok: false, cause: accountRows }
      }

      const activeAccountIds = new Set(
        accountRows
          .filter((account) => account.status === "active")
          .map((account) => String(account.id)),
      )

      const linksByEmployee = new Map(
        links.flatMap((link) =>
          activeAccountIds.has(link.accountId) ? [[link.employeeId, link] as const] : [],
        ),
      )

      return {
        ok: true,
        schedules: employees.results.map((employee) => {
          const employeeId = employee.id

          const schedule =
            schedules.get(employeeId) ?? ReadOrganizationWorkforceSnapshot.emptySchedule(employeeId)

          const link = linksByEmployee.get(employee.id)

          return {
            employee: {
              id: employeeId,
              // 接続済みで有効な公開 resource の無い従業員は空の氏名で返し、正規の形式の検証で拒否させる。
              officialName: employee.officialName ?? "",
              employeeCode: employee.employeeCode,
              email: employee.email,
              phone: employee.phone,
            },
            baselineState: baselineStates.get(employeeId),
            employments: schedule.employments,
            statuses: schedule.statuses,
            assignments: schedule.assignments,
            responsibilities: schedule.responsibilities,
            accountLink:
              link === undefined
                ? null
                : {
                    accountId: restoreOpaqueWorkforceId("system_account", link.accountId),
                    employeeId,
                  },
          }
        }),
      }
    } catch (cause) {
      return { ok: false, cause }
    }
  }

  private static emptySchedule(employeeId: EmployeeId): WorkforceLifecycleSchedule {
    return { employeeId, employments: [], statuses: [], assignments: [], responsibilities: [] }
  }
}
