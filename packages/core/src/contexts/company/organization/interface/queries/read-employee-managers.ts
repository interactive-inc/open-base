import type { Context } from "@open-base/core/lib/database/execution-context"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import { ResolveWorkforceManagementRelationsService } from "@open-base/core/company/organization/domain/services/resolve-workforce-management-relations.service"
import { ReadCompanySnapshotEmployeesAdapter } from "@open-base/core/company/organization/infrastructure/adapters/read-company-snapshot-employees.adapter"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import type { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"

type Props = Readonly<{
  workforce: WorkforceStateValue
  reportingRelations: ReadonlyArray<
    Extract<ManagementRelation, Readonly<{ reportingRelationId: unknown }>>
  >
  asOf: CalendarDate
  organizationRevision: number
  companyRevision: number
}>

type OrganizationUnitManagers = Readonly<{
  code: string
  officialName: string
  managerEmployeeIds: ReadonlyArray<EmployeeId>
  managerEmployeeCodes: ReadonlyArray<string>
}>

/** 一人の従業員の上長を、基準日に有効な組織の単位ごとに返す。人事状態を読んだ版から変わっていれば競合を返す。 */
export class ReadEmployeeManagers {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<ReadonlyMap<OrganizationUnitId, OrganizationUnitManagers> | CompanyOperationError> {
    const organization = await new ReadOrganizationUnits(this.c).readSnapshot(props.asOf)

    if (!organization.ok) {
      return new CompanyUnavailableError(
        "組織情報を読み直してください。",
        "organization_snapshot_unavailable",
        { cause: organization.cause },
      )
    }

    if (organization.snapshot.revision !== props.organizationRevision) {
      return new CompanyConflictError(
        "組織情報が変わりました。読み直してください。",
        "organization_revision_conflict",
      )
    }

    const relations = new ResolveWorkforceManagementRelationsService().resolve({
      states: [props.workforce],
      reportingRelations: props.reportingRelations,
    })

    if (relations instanceof Error) {
      return new CompanyUnavailableError(
        "上長関係を確認してください。",
        "lifecycle_projection_mismatch",
        { cause: relations },
      )
    }

    const managers = await new ReadCompanySnapshotEmployeesAdapter(this.c).read({
      employeeIds: [...new Set(relations.map((relation) => relation.managerEmployeeId))],
      asOf: props.asOf,
      organizationRevision: props.organizationRevision,
      companyRevision: props.companyRevision,
    })

    if (managers instanceof CompanyOperationError) {
      return managers
    }

    if (managers instanceof Error) {
      return new CompanyUnexpectedError("上長情報を読み直してください。", { cause: managers })
    }

    const codeById = new Map(managers.map((manager) => [manager.id, manager.employeeCode]))
    const managersByUnit = new Map<OrganizationUnitId, OrganizationUnitManagers>()

    for (const unit of organization.snapshot.units) {
      if (unit.isVoid || !new HalfOpenPeriod(unit).containsDate(props.asOf)) {
        continue
      }

      const managerEmployeeIds = [
        ...new Set(
          relations
            .filter((relation) => relation.organizationUnitId === unit.organizationUnitId)
            .map((relation) => relation.managerEmployeeId),
        ),
      ].toSorted()

      managersByUnit.set(unit.organizationUnitId, {
        code: unit.code,
        officialName: unit.officialName,
        managerEmployeeIds,
        managerEmployeeCodes: managerEmployeeIds.flatMap((id) => codeById.get(id) ?? []).toSorted(),
      })
    }

    return managersByUnit
  }
}
