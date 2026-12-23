import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { WorkforceStateProps } from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import type { OrganizationalAuthorityReportingRelationEvidence } from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { CompanyReportingRelationsReadAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-reporting-relations-read.adapter"
import { EmployeeLifecycleWorkforceAdapter } from "@open-base/core/company/organization/infrastructure/adapters/employee-lifecycle-workforce.adapter"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadWorkforceState } from "@open-base/core/company/organization/lib/read-workforce-state"
import {
  CompanyNotFoundError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"

type Props = Readonly<{
  employeeId: EmployeeId
  asOf: CalendarDate
}>

type EmployeeWorkforceState = Readonly<{
  workforce: WorkforceStateProps
  reportingRelations: ReadonlyArray<OrganizationalAuthorityReportingRelationEvidence>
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

    const workforce = await new ReadWorkforceState({
      workforce: new EmployeeLifecycleWorkforceAdapter(this.c),
      organization: new ReadOrganizationUnits(this.c),
    }).execute({ employeeId: props.employeeId, asOf: props.asOf })

    if (workforce.kind === "not_found") {
      return new CompanyNotFoundError("従業員が見つかりません", "employee_not_found")
    }

    if (workforce.kind === "unavailable") {
      return new CompanyUnexpectedError("基準日現在の人事状態を取得できません", {
        cause: workforce.cause,
      })
    }

    if (workforce.kind === "invalid_schedule") {
      return new CompanyUnavailableError(
        "人事ライフサイクルの保存状態が不正です",
        "lifecycle_projection_mismatch",
        { cause: workforce.error },
      )
    }

    if (workforce.kind === "invalid_organization") {
      return new CompanyUnavailableError(
        "会社組織の保存状態が不正です",
        "lifecycle_projection_mismatch",
        { cause: workforce.error },
      )
    }

    return {
      workforce: workforce.state,
      reportingRelations: reporting.relations.filter(
        (relation) => relation.employeeId === props.employeeId,
      ),
      organizationRevision: workforce.organizationRevision,
      companyRevision: reporting.companyRevision,
    }
  }
}
