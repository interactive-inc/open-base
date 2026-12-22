import { OrganizationalAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type {
  OrganizationalAuthorityManagementEdgeEvidence,
  OrganizationalAuthorityReportingRelationEvidence,
} from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { managementAuthority } from "@open-base/core/company/organization/lib/management-authority"
import type { WorkforceStateProps } from "@open-base/core/company/workforce/domain/values/workforce-state.value"

export class ResolveWorkforceManagementRelationsService {
  /** 未移行の所属と公開関係が同じ管理範囲を所有するときは、重複や上書きを推測しない。 */
  resolve(
    props: Readonly<{
      states: ReadonlyArray<WorkforceStateProps>
      reportingRelations: ReadonlyArray<OrganizationalAuthorityReportingRelationEvidence>
    }>,
  ): ReadonlyArray<OrganizationalAuthorityManagementEdgeEvidence> | OrganizationalAuthorityError {
    const assignments = managementAuthority.listAssignmentManagementRelations(props.states)

    const legacyScopes = new Set(
      assignments.map((relation) =>
        JSON.stringify([relation.employeeId, relation.organizationUnitId]),
      ),
    )

    if (
      props.reportingRelations.some((relation) =>
        legacyScopes.has(JSON.stringify([relation.employeeId, relation.organizationUnitId])),
      )
    ) {
      return new OrganizationalAuthorityError("organizational_authority_reporting_source_conflict")
    }

    return [...assignments, ...props.reportingRelations]
  }
}
