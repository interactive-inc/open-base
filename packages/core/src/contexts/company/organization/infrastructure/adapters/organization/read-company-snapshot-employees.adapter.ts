import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyEmployeeDirectoryEntry } from "@open-base/core/company/workforce/domain/values/employee-directory-entry.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import {
  CompanyConflictError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyReportingRelationsReadAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/company-reporting-relations-read.adapter"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"

/** 検証済み組織snapshotと同じ基準日・revisionの従業員情報だけを返す。 */
export class ReadCompanySnapshotEmployeesAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(input: {
    employeeIds: ReadonlyArray<EmployeeId>
    asOf: CalendarDate
    organizationRevision: number
    companyRevision: number
  }): Promise<ReadonlyArray<CompanyEmployeeDirectoryEntry> | Error> {
    const employees = await new OpenCompanyEmployeeDirectory(this.c).findForEmployeeIds(
      input.employeeIds,
      input.asOf,
    )

    if (employees instanceof Error) {
      return employees
    }

    const organization = await new ReadOrganizationUnits(this.c).readRevision()
    const company = await new CompanyReportingRelationsReadAdapter(this.c).readRevision()

    if (!organization.ok || !company.ok) {
      return new CompanyUnavailableError(
        "Company revisionを読み出せません",
        "organization_snapshot_unavailable",
      )
    }

    if (
      organization.revision !== input.organizationRevision ||
      company.revision !== input.companyRevision
    ) {
      return new CompanyConflictError(
        "組織revisionが変化したため従業員情報を固定できません",
        "organization_revision_conflict",
      )
    }

    if (employees.length !== new Set(input.employeeIds).size) {
      return new CompanyConflictError(
        "組織snapshotの従業員情報が不足しています",
        "organization_snapshot_invalid",
      )
    }

    return employees
  }
}
