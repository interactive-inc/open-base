import { ReadOrganizationWorkforceState } from "@open-base/core/company/organization/lib/workforce/read-organization-workforce-state"
import type { CompanyReportingRelationsReadPort } from "@open-base/core/company/organization/interface/ports/company-reporting-relations-read"
import {
  type WorkforceSnapshotReadPort,
  type OrganizationUnitReadPort,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type {
  OrganizationalAuthorityCriterion,
  OrganizationalAuthorityResolution,
} from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { OrganizationalAuthorityError } from "@open-base/core/company/organization/domain/errors"
import { ResolveOrganizationalAuthorityService } from "@open-base/core/company/organization/domain/services/resolve-organizational-authority.service"
import type { WorkforceStateResolutionError } from "@open-base/core/company/workforce/domain/errors"
import { type OrganizationInvariantViolation } from "@open-base/core/company/organization/lib/organization-invariant"
import type { WorkforceInvariantViolation } from "@open-base/core/company/organization/lib/workforce-invariant"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

type ResolveOrganizationAuthorityResult =
  | Readonly<{ kind: "resolved"; resolution: OrganizationalAuthorityResolution }>
  | Readonly<{
      kind: "invalid"
      error:
        | OrganizationInvariantViolation
        | WorkforceInvariantViolation
        | WorkforceStateResolutionError
        | OrganizationalAuthorityError
    }>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

type Props = Readonly<{
  subjectEmployeeId: EmployeeId | null
  criteria: ReadonlyArray<OrganizationalAuthorityCriterion>
  asOf: CalendarDate
}>

/** 同一organization revisionの全Workforce stateからCompany組織資格を解決する。 */
export class ResolveOrganizationAuthority {
  constructor(
    private readonly ports: Readonly<{
      organization: OrganizationUnitReadPort
      workforce: WorkforceSnapshotReadPort
      reporting: CompanyReportingRelationsReadPort
    }>,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ResolveOrganizationAuthorityResult> {
    try {
      const snapshot = await new ReadOrganizationWorkforceState(this.ports).execute({
        asOf: props.asOf,
      })

      if (snapshot.kind !== "found") {
        return snapshot
      }

      const resolution = new ResolveOrganizationalAuthorityService().resolve({
        snapshot: {
          schemaVersion: 1,
          source: "lifecycle",
          asOf: props.asOf,
          organizationRevision: snapshot.organization.revision,
          companyRevision: snapshot.companyRevision,
        },
        subjectEmployeeId: props.subjectEmployeeId,
        criteria: props.criteria,
        states: snapshot.employees,
        managementRelations: snapshot.managementRelations,
        accountLinks: snapshot.accountLinks,
      })

      return resolution instanceof OrganizationalAuthorityError
        ? { kind: "invalid", error: resolution }
        : { kind: "resolved", resolution }
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
