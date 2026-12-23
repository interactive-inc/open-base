import { OrganizationalAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"

type Props = Readonly<{
  states: ReadonlyArray<WorkforceStateValue>
  reportingRelations: ReadonlyArray<
    Extract<ManagementRelation, Readonly<{ reportingRelationId: unknown }>>
  >
}>

export class ResolveWorkforceManagementRelationsService {
  /** 未移行の所属と公開関係が同じ管理範囲を所有するときは、重複や上書きを推測しない。 */
  resolve(props: Props): ReadonlyArray<ManagementRelation> | OrganizationalAuthorityError {
    const assignments = props.states.flatMap((state) => this.assignmentRelations(state))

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

  /** 所属に記録された上長は、元の期間と版を根拠として残す。 */
  private assignmentRelations(state: WorkforceStateValue): ReadonlyArray<ManagementRelation> {
    return state.assignments.flatMap((assignment) =>
      assignment.managerEmployeeId === null
        ? []
        : [
            {
              employeeId: assignment.employeeId,
              managerEmployeeId: assignment.managerEmployeeId,
              organizationUnitId: assignment.organizationUnitId,
              assignmentPeriodId: assignment.periodId,
              assignmentRevision: assignment.revision,
              asOf: state.asOf,
            },
          ],
    )
  }
}
