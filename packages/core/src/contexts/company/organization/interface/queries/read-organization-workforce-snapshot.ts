import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"
import { ReadWorkforceBaselineStates } from "@open-base/core/company/workforce/interface/operations/read-workforce-baseline-states"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { CompanyEmployeeProfileSql } from "@open-base/core/company/workforce/interface/queries/company-employee-profile-sql"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { WorkforceMemberValue } from "@open-base/core/company/organization/domain/values/workforce-member.value"
import { AttachOrganizationPeriods } from "@open-base/core/company/organization/interface/queries/attach-organization-periods"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { sql } from "drizzle-orm"
import {
  organizationAssignmentPeriodVersions,
  organizationResponsibilityPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"
import { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"
import { LatestLifecycleScheduleValue } from "@open-base/core/company/workforce/domain/values/latest-lifecycle-schedule.value"
import { EmployeeSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-snapshot.value"

const zAccountId = z.uuid().brand<"AccountId">()

type EmployeeRow = Readonly<{
  id: EmployeeId
  employeeCode: string | null
  officialName: string | null
  email: string | null
  phone: string | null
}>

type PeriodRows = Parameters<AttachOrganizationPeriods["execute"]>[0]

/** 全従業員の氏名、履歴、アカウントの対応を、それぞれの正本から読んで一つにまとめる。 */
export class ReadOrganizationWorkforceSnapshot {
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

  async readAllSnapshot(
    asOf?: CalendarDate,
  ): Promise<
    | Readonly<{ ok: true; members: ReadonlyArray<WorkforceMemberValue> }>
    | Readonly<{ ok: false; cause: unknown }>
  > {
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
        ).all<PeriodRows["assignmentRows"][number]>(),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT period_id AS periodId, revision, employment_id AS employmentId,
                  employee_id AS employeeId, organization_unit_id AS organizationUnitId,
                  responsibility_type AS responsibilityType, starts_on AS startsOn,
                  ends_on AS endsOn, is_void AS isVoid,
                  recorded_by_action_id AS recordedByActionId, recorded_at AS recordedAt
             FROM ${organizationResponsibilityPeriodVersions}
             ORDER BY period_id, revision`,
        ).all<PeriodRows["responsibilityRows"][number]>(),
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
        schedules: sourceSchedules.flatMap((schedule) =>
          new LatestLifecycleScheduleValue(schedule).toWorkforceSchedules(),
        ),
        assignmentRows: assignments.results,
        responsibilityRows: responsibilities.results,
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
        members: employees.results.map((employee) => {
          const schedule = schedules.get(employee.id)
          const link = linksByEmployee.get(employee.id)

          return new WorkforceMemberValue({
            employee: new EmployeeSnapshotValue({
              id: employee.id,
              // 接続済みで有効な公開 resource の無い従業員は空の氏名で返し、正規の形式の検証で拒否させる。
              officialName: employee.officialName ?? "",
              employeeCode: employee.employeeCode,
              email: employee.email,
              phone: employee.phone,
            }),
            schedule: new WorkforceScheduleValue({
              employeeId: employee.id,
              baselineState: baselineStates.get(employee.id),
              employments: schedule?.employments ?? [],
              statuses: schedule?.statuses ?? [],
              assignments: schedule?.assignments ?? [],
              responsibilities: schedule?.responsibilities ?? [],
            }),
            accountLink:
              link === undefined
                ? null
                : {
                    accountId: WorkforceIdValue.restoreOpaque("system_account", link.accountId),
                    employeeId: employee.id,
                  },
          })
        }),
      }
    } catch (cause) {
      return { ok: false, cause }
    }
  }
}
