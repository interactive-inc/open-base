import {
  type WorkforceSnapshotReadPort,
  type OrganizationUnitReadPort,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import {
  WorkforceSnapshotChangedError,
  type WorkforceStateResolutionError,
} from "@open-base/core/company/workforce/domain/errors"
import type { OrganizationalAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type { CompanyReportingRelationsReadPort } from "@open-base/core/company/organization/interface/ports/company-reporting-relations-read"
import type { OrganizationalAuthorityManagementEdgeEvidence } from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/lib/workforce-schedule"
import { ResolveWorkforceManagementRelationsService } from "@open-base/core/company/organization/domain/services/resolve-workforce-management-relations.service"
import { authorityProjection } from "@open-base/core/company/organization/lib/authority-projection"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { OrganizationUnitSnapshot } from "@open-base/core/company/organization/lib/organization-unit"
import {
  type WorkforceStateProps,
  WorkforceStateValue,
} from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import { type OrganizationInvariantViolation } from "@open-base/core/company/organization/lib/organization-invariant"
import { ValidateOrganizationUnitSnapshotService } from "@open-base/core/company/organization/domain/services/validate-organization-unit-snapshot.service"
import type { WorkforceInvariantViolation } from "@open-base/core/company/organization/lib/workforce-invariant"
import { ValidateWorkforceSchedulesService } from "@open-base/core/company/organization/domain/services/validate-workforce-schedules.service"

type ReadOrganizationWorkforceStateResult =
  | Readonly<{
      kind: "found"
      organization: OrganizationUnitSnapshot
      employees: ReadonlyArray<WorkforceStateProps>
      managementRelations: ReadonlyArray<OrganizationalAuthorityManagementEdgeEvidence>
      accountLinks: ReadonlyArray<AccountEmployeeLink>
      companyRevision: number
    }>
  | Readonly<{
      kind: "invalid"
      error:
        | OrganizationInvariantViolation
        | WorkforceInvariantViolation
        | WorkforceStateResolutionError
        | OrganizationalAuthorityError
    }>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

type Deps = Readonly<{
  organization: OrganizationUnitReadPort
  workforce: WorkforceSnapshotReadPort
  reporting: CompanyReportingRelationsReadPort
}>

type Props = Readonly<{ asOf: CalendarDate }>

/** 同一revisionのOrgUnit、Assignment、Responsibilityを一つの時点snapshotとして読む。 */
export class ReadOrganizationWorkforceState {
  constructor(private readonly deps: Deps) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadOrganizationWorkforceStateResult> {
    try {
      const reporting = await this.deps.reporting.readSnapshot(props.asOf)

      if (!reporting.ok) {
        return { kind: "unavailable", cause: reporting.cause }
      }

      const organization = await this.deps.organization.readSnapshot(props.asOf)

      if (!organization.ok) {
        return { kind: "unavailable", cause: organization.cause }
      }

      const organizationError = new ValidateOrganizationUnitSnapshotService().validate(
        organization.snapshot,
      )

      if (organizationError !== null) {
        return { kind: "invalid", error: organizationError }
      }

      const workforce = await this.deps.workforce.readAllSnapshot(props.asOf)

      if (!workforce.ok) {
        return { kind: "unavailable", cause: workforce.cause }
      }

      const workforceError = new ValidateWorkforceSchedulesService().validate({
        schedules: workforce.schedules,
        organizationUnitPeriods: organization.snapshot.units,
      })

      if (workforceError !== null) {
        return { kind: "invalid", error: workforceError }
      }

      const employees: WorkforceStateProps[] = []

      for (const schedule of workforce.schedules) {
        const employee = WorkforceStateValue.resolve(
          {
            employeeId: schedule.employee.id,
            baselineState: schedule.baselineState,
            employments: schedule.employments,
            statuses: schedule.statuses,
            assignments: schedule.assignments,
            responsibilities: schedule.responsibilities,
          },
          props.asOf,
        )

        if (employee instanceof Error) {
          return { kind: "invalid", error: employee }
        }

        employees.push(employee)
      }

      const revision = await this.deps.organization.readRevision()

      if (!revision.ok) {
        return { kind: "unavailable", cause: revision.cause }
      }

      const companyRevision = await this.deps.reporting.readRevision()

      if (!companyRevision.ok) {
        return { kind: "unavailable", cause: companyRevision.cause }
      }

      if (
        revision.revision !== organization.snapshot.revision ||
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

      const accountLinks = workforce.schedules.flatMap((schedule) =>
        schedule.accountLink === null ? [] : [schedule.accountLink],
      )

      const authorityError = authorityProjection.validateOrganizationalAuthorityProjection({
        snapshot: {
          schemaVersion: 1,
          source: "lifecycle",
          asOf: props.asOf,
          organizationRevision: organization.snapshot.revision,
          companyRevision: reporting.companyRevision,
        },
        subjectEmployeeId: null,
        criteria: [],
        states: employees,
        managementRelations,
        accountLinks,
      })

      if (authorityError !== null) {
        return { kind: "invalid", error: authorityError }
      }

      return {
        kind: "found",
        organization: organization.snapshot,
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
