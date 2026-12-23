import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import { CompanyReportingRelationsReadAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-reporting-relations-read.adapter"
import { EmployeeLifecycleWorkforceAdapter } from "@open-base/core/company/organization/infrastructure/adapters/employee-lifecycle-workforce.adapter"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { OrganizationStructureValue } from "@open-base/core/company/organization/domain/values/organization-structure.value"
import { WorkforceScheduleConsistencyValue } from "@open-base/core/company/organization/domain/values/workforce-schedule-consistency.value"
import {
  WorkforceSnapshotChangedError,
  WorkforceStateResolutionError,
} from "@open-base/core/company/workforce/domain/errors"
import {
  CompanyNotFoundError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"

type Props = Readonly<{
  employeeId: EmployeeId
  asOf: CalendarDate
}>

type EmployeeWorkforceState = Readonly<{
  workforce: WorkforceStateValue
  reportingRelations: ReadonlyArray<
    Extract<ManagementRelation, Readonly<{ reportingRelationId: unknown }>>
  >
  organizationRevision: number
  companyRevision: number
}>

/** 一人の従業員の基準日の在籍・所属・責務と指揮命令を、読んだ版と一緒に返す。 */
export class ReadEmployeeWorkforceState {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<EmployeeWorkforceState | CompanyOperationError> {
    const reporting = await new CompanyReportingRelationsReadAdapter(this.c).readSnapshot(
      props.asOf,
    )

    if (!reporting.ok) {
      return new CompanyUnavailableError(
        "上長関係を読み直してください。",
        "organization_snapshot_unavailable",
        { cause: reporting.cause },
      )
    }

    const organization = await new ReadOrganizationUnits(this.c).readSnapshot(props.asOf)

    if (!organization.ok) {
      return this.unavailable(organization.cause)
    }

    const structure = OrganizationStructureValue.restore(organization.snapshot)

    if (!(structure instanceof OrganizationStructureValue)) {
      return new CompanyUnavailableError(
        "会社組織の保存状態が不正です",
        "lifecycle_projection_mismatch",
        { cause: structure },
      )
    }

    const loaded = await new EmployeeLifecycleWorkforceAdapter(this.c).findByEmployeeId(
      props.employeeId,
    )

    if (!loaded.ok) {
      return this.unavailable(loaded.cause)
    }

    if (loaded.schedule === null) {
      return new CompanyNotFoundError("従業員が見つかりません", "employee_not_found")
    }

    const revision = await new ReadOrganizationUnits(this.c).readRevision()

    if (!revision.ok) {
      return this.unavailable(revision.cause)
    }

    if (revision.revision !== structure.revision) {
      return this.unavailable(new WorkforceSnapshotChangedError())
    }

    const violation = new WorkforceScheduleConsistencyValue({
      schedule: loaded.schedule,
      organizationUnitPeriods: structure.units,
    }).violation

    if (violation !== null) {
      return this.invalidSchedule(violation)
    }

    const state = WorkforceStateValue.resolve(loaded.schedule, props.asOf)

    if (state instanceof WorkforceStateResolutionError) {
      return this.invalidSchedule(state)
    }

    return {
      workforce: state,
      reportingRelations: reporting.relations.filter(
        (relation) => relation.employeeId === props.employeeId,
      ),
      organizationRevision: structure.revision,
      companyRevision: reporting.companyRevision,
    }
  }

  private unavailable(cause: unknown): CompanyUnexpectedError {
    return new CompanyUnexpectedError("基準日現在の人事状態を取得できません", { cause })
  }

  private invalidSchedule(cause: unknown): CompanyUnavailableError {
    return new CompanyUnavailableError(
      "人事ライフサイクルの保存状態が不正です",
      "lifecycle_projection_mismatch",
      { cause },
    )
  }
}
