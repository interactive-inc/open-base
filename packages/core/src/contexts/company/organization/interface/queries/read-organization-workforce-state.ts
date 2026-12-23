import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { OrganizationalAuthorityError } from "@open-base/core/company/organization/domain/errors"
import { ResolveWorkforceManagementRelationsService } from "@open-base/core/company/organization/domain/services/resolve-workforce-management-relations.service"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import type { OrganizationInvariantViolationValue } from "@open-base/core/company/organization/domain/values/organization-invariant-violation.value"
import { OrganizationStructureValue } from "@open-base/core/company/organization/domain/values/organization-structure.value"
import { OrganizationalAuthorityProjectionValue } from "@open-base/core/company/organization/domain/values/organizational-authority-projection.value"
import type { WorkforceInvariantViolationValue } from "@open-base/core/company/organization/domain/values/workforce-invariant-violation.value"
import { WorkforceRosterValue } from "@open-base/core/company/organization/domain/values/workforce-roster.value"
import { CompanyReportingRelationsReadAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-reporting-relations-read.adapter"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import {
  WorkforceSnapshotChangedError,
  type WorkforceStateResolutionError,
} from "@open-base/core/company/workforce/domain/errors"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/domain/values/account-employee-link.value"
import { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{ asOf: CalendarDate }>

type Result =
  | Readonly<{
      kind: "found"
      organization: OrganizationStructureValue
      employees: ReadonlyArray<WorkforceStateValue>
      managementRelations: ReadonlyArray<ManagementRelation>
      accountLinks: ReadonlyArray<AccountEmployeeLink>
      companyRevision: number
    }>
  | Readonly<{
      kind: "invalid"
      error:
        | OrganizationInvariantViolationValue
        | WorkforceInvariantViolationValue
        | WorkforceStateResolutionError
        | OrganizationalAuthorityError
    }>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

/** 組織、全従業員の状態、上長関係、アカウントの対応を、同じ版で揃えて読む。揃わなければ結果を返さない。 */
export class ReadOrganizationWorkforceState {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result> {
    try {
      const reporting = await new CompanyReportingRelationsReadAdapter(this.c).readSnapshot(
        props.asOf,
      )

      if (!reporting.ok) {
        return { kind: "unavailable", cause: reporting.cause }
      }

      const organization = await new ReadOrganizationUnits(this.c).readSnapshot(props.asOf)

      if (!organization.ok) {
        return { kind: "unavailable", cause: organization.cause }
      }

      const structure = OrganizationStructureValue.restore(organization.snapshot)

      if (!(structure instanceof OrganizationStructureValue)) {
        return { kind: "invalid", error: structure }
      }

      const workforce = await new ReadOrganizationWorkforceSnapshot(this.c).readAllSnapshot(
        props.asOf,
      )

      if (!workforce.ok) {
        return { kind: "unavailable", cause: workforce.cause }
      }

      const violation = new WorkforceRosterValue({
        members: workforce.members,
        organizationUnitPeriods: structure.units,
      }).violation

      if (violation !== null) {
        return { kind: "invalid", error: violation }
      }

      const employees: WorkforceStateValue[] = []

      for (const member of workforce.members) {
        const employee = WorkforceStateValue.resolve(member.schedule, props.asOf)

        if (employee instanceof Error) {
          return { kind: "invalid", error: employee }
        }

        employees.push(employee)
      }

      const revision = await new ReadOrganizationUnits(this.c).readRevision()

      if (!revision.ok) {
        return { kind: "unavailable", cause: revision.cause }
      }

      const companyRevision = await new CompanyReportingRelationsReadAdapter(this.c).readRevision()

      if (!companyRevision.ok) {
        return { kind: "unavailable", cause: companyRevision.cause }
      }

      if (
        revision.revision !== structure.revision ||
        companyRevision.revision !== reporting.companyRevision
      ) {
        return { kind: "unavailable", cause: new WorkforceSnapshotChangedError() }
      }

      const managementRelations = new ResolveWorkforceManagementRelationsService().resolve({
        states: employees,
        reportingRelations: reporting.relations,
      })

      if (managementRelations instanceof Error) {
        return { kind: "invalid", error: managementRelations }
      }

      const accountLinks = workforce.members.flatMap((member) =>
        member.accountLink === null ? [] : [member.accountLink],
      )

      const projection = OrganizationalAuthorityProjectionValue.create({
        snapshot: {
          schemaVersion: 1,
          source: "lifecycle",
          asOf: props.asOf,
          organizationRevision: structure.revision,
          companyRevision: reporting.companyRevision,
        },
        subjectEmployeeId: null,
        criteria: [],
        states: employees,
        managementRelations,
        accountLinks,
      })

      if (projection instanceof Error) {
        return { kind: "invalid", error: projection }
      }

      return {
        kind: "found",
        organization: structure,
        employees,
        managementRelations,
        accountLinks,
        companyRevision: reporting.companyRevision,
      }
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
