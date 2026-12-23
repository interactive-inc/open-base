import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { SystemAccountId } from "@open-base/core/company/kernel/domain/values/system-account-id.value"
import { OrganizationalAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import type { OrganizationalAuthorityEvidence } from "@open-base/core/company/organization/domain/values/organizational-authority-evidence.value"
import { OrganizationalAuthorityProjectionValue } from "@open-base/core/company/organization/domain/values/organizational-authority-projection.value"
import { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/domain/values/account-employee-link.value"

type Candidate = Readonly<{
  employeeId: EmployeeId
  evidence: OrganizationalAuthorityEvidence
}>

type OrganizationalAuthorityResolution = Readonly<{
  snapshot: OrganizationalAuthorityProjectionValue["snapshot"]
  candidates: ReadonlyArray<
    Readonly<{
      employeeId: EmployeeId
      accountId: SystemAccountId
      qualification: Readonly<{
        criterionIndex: number
        evidence: OrganizationalAuthorityEvidence
      }>
    }>
  >
}>

export class ResolveOrganizationalAuthorityService {
  /** Companyの固定済みWorkforce projectionだけから組織上の判断候補を解決する。 */
  resolve(
    props: Parameters<typeof OrganizationalAuthorityProjectionValue.create>[0],
  ): OrganizationalAuthorityResolution | OrganizationalAuthorityError {
    const projection = OrganizationalAuthorityProjectionValue.create(props)

    if (projection instanceof OrganizationalAuthorityError) {
      return projection
    }

    const statesByEmployee = new Map(projection.states.map((state) => [state.employeeId, state]))
    const linksByEmployee = new Map<EmployeeId, AccountEmployeeLink>()

    for (const link of projection.accountLinks) {
      linksByEmployee.set(link.employeeId, link)
    }

    const candidates: OrganizationalAuthorityResolution["candidates"][number][] = []

    for (const entry of projection.criteria.entries()) {
      for (const candidate of this.candidatesOf({
        criterion: entry[1],
        statesByEmployee,
        managementRelations: projection.managementRelations,
        subjectEmployeeId: projection.subjectEmployeeId,
        asOf: projection.snapshot.asOf,
      })) {
        if (candidate.employeeId === projection.subjectEmployeeId) {
          continue
        }

        const state = statesByEmployee.get(candidate.employeeId)
        const link = linksByEmployee.get(candidate.employeeId)

        if (state === undefined || !state.isEligible || link === undefined) {
          continue
        }

        candidates.push({
          employeeId: candidate.employeeId,
          accountId: link.accountId,
          qualification: { criterionIndex: entry[0], evidence: candidate.evidence },
        })
      }
    }

    return { snapshot: projection.snapshot, candidates }
  }

  private candidatesOf(props: {
    criterion: OrganizationalAuthorityProjectionValue["criteria"][number]
    statesByEmployee: ReadonlyMap<EmployeeId, WorkforceStateValue>
    managementRelations: ReadonlyArray<ManagementRelation>
    subjectEmployeeId: EmployeeId | null
    asOf: CalendarDate
  }): ReadonlyArray<Candidate> {
    if (props.criterion.kind === "employee") {
      return [
        {
          employeeId: props.criterion.employeeId,
          evidence: { kind: "employee", employeeId: props.criterion.employeeId },
        },
      ]
    }

    if (
      props.subjectEmployeeId === null &&
      props.criterion.kind !== "target_organization_manager" &&
      props.criterion.kind !== "responsibility"
    ) {
      return []
    }

    const subject =
      props.subjectEmployeeId === null
        ? undefined
        : props.statesByEmployee.get(props.subjectEmployeeId)

    const subjectAssignments =
      subject === undefined
        ? []
        : subject.assignments.toSorted(ResolveOrganizationalAuthorityService.compareAssignments)

    if (props.criterion.kind === "direct_manager") {
      return props.managementRelations
        .filter((relation) => relation.employeeId === props.subjectEmployeeId)
        .toSorted(ResolveOrganizationalAuthorityService.compareManagementRelations)
        .map((relation) => {
          const evidence: OrganizationalAuthorityEvidence =
            "assignmentPeriodId" in relation
              ? { kind: "direct_manager", assignment: relation }
              : { kind: "direct_manager", reportingRelation: relation }

          return { employeeId: relation.managerEmployeeId, evidence }
        })
    }

    const responsibilities = [...props.statesByEmployee.values()]
      .flatMap((state) => state.responsibilities)
      .toSorted(ResolveOrganizationalAuthorityService.compareResponsibilities)

    if (props.criterion.kind === "subject_organization_manager") {
      return subjectAssignments.flatMap((assignment) =>
        responsibilities
          .filter(
            (responsibility) =>
              responsibility.responsibilityType === "MANAGER" &&
              responsibility.organizationUnitId === assignment.organizationUnitId,
          )
          .map(
            (responsibility): Candidate => ({
              employeeId: responsibility.employeeId,
              evidence: {
                kind: "organization_manager",
                scope: "subject",
                subjectAssignment: this.assignmentEvidence(assignment, props.asOf),
                responsibility: this.responsibilityEvidence(responsibility, props.asOf),
              },
            }),
          ),
      )
    }

    if (props.criterion.kind === "target_organization_manager") {
      const criterion = props.criterion

      return responsibilities
        .filter(
          (responsibility) =>
            responsibility.responsibilityType === "MANAGER" &&
            responsibility.organizationUnitId === criterion.organizationUnitId,
        )
        .map(
          (responsibility): Candidate => ({
            employeeId: responsibility.employeeId,
            evidence: {
              kind: "organization_manager",
              scope: "target",
              subjectAssignment: null,
              responsibility: this.responsibilityEvidence(responsibility, props.asOf),
            },
          }),
        )
    }

    if (props.criterion.kind === "responsibility") {
      const criterion = props.criterion

      return responsibilities
        .filter(
          (responsibility) =>
            responsibility.responsibilityType === criterion.responsibilityType &&
            (criterion.organizationUnitId === null ||
              responsibility.organizationUnitId === criterion.organizationUnitId),
        )
        .map(
          (responsibility): Candidate => ({
            employeeId: responsibility.employeeId,
            evidence: {
              kind: "responsibility",
              responsibility: this.responsibilityEvidence(responsibility, props.asOf),
            },
          }),
        )
    }

    if (props.subjectEmployeeId === null) {
      return []
    }

    return this.managementChainCandidates({
      managementRelations: props.managementRelations,
      subjectEmployeeId: props.subjectEmployeeId,
    })
  }

  private managementChainCandidates(props: {
    managementRelations: ReadonlyArray<ManagementRelation>
    subjectEmployeeId: EmployeeId
  }): ReadonlyArray<Candidate> {
    const edgesByEmployee = new Map<EmployeeId, ManagementRelation[]>()

    for (const relation of props.managementRelations.toSorted(
      ResolveOrganizationalAuthorityService.compareManagementRelations,
    )) {
      const edges = edgesByEmployee.get(relation.employeeId)

      if (edges === undefined) {
        edgesByEmployee.set(relation.employeeId, [relation])
      } else {
        edges.push(relation)
      }
    }

    const pending = (edgesByEmployee.get(props.subjectEmployeeId) ?? []).map((edge) => ({
      employeeId: edge.managerEmployeeId,
      path: [edge],
    }))

    const visited = new Set<EmployeeId>([props.subjectEmployeeId])
    const candidates: Candidate[] = []

    for (let index = 0; index < pending.length; index += 1) {
      const current = pending[index]

      if (current === undefined) {
        continue
      }

      if (visited.has(current.employeeId)) {
        continue
      }

      visited.add(current.employeeId)

      candidates.push({
        employeeId: current.employeeId,
        evidence: { kind: "management_chain", path: current.path },
      })

      pending.push(
        ...(edgesByEmployee.get(current.employeeId) ?? []).map((edge) => ({
          employeeId: edge.managerEmployeeId,
          path: [...current.path, edge],
        })),
      )
    }

    return candidates
  }

  private assignmentEvidence(assignment: OrgAssignmentPeriod, asOf: CalendarDate) {
    return {
      employeeId: assignment.employeeId,
      managerEmployeeId: assignment.managerEmployeeId,
      organizationUnitId: assignment.organizationUnitId,
      assignmentPeriodId: assignment.periodId,
      assignmentRevision: assignment.revision,
      asOf,
    }
  }

  private responsibilityEvidence(responsibility: OrgResponsibilityPeriod, asOf: CalendarDate) {
    return {
      employeeId: responsibility.employeeId,
      organizationUnitId: responsibility.organizationUnitId,
      responsibilityType: responsibility.responsibilityType,
      responsibilityPeriodId: responsibility.periodId,
      responsibilityRevision: responsibility.revision,
      asOf,
    }
  }

  private static compareAssignments(
    this: void,
    left: OrgAssignmentPeriod,
    right: OrgAssignmentPeriod,
  ): number {
    return (
      String(left.managerEmployeeId).localeCompare(String(right.managerEmployeeId)) ||
      left.organizationUnitId.localeCompare(right.organizationUnitId) ||
      left.periodId.localeCompare(right.periodId)
    )
  }

  private static compareManagementRelations(
    this: void,
    left: ManagementRelation,
    right: ManagementRelation,
  ): number {
    const leftSource =
      "assignmentPeriodId" in left
        ? `assignment:${left.assignmentPeriodId}`
        : `reporting-relation:${left.reportingRelationId}`

    const rightSource =
      "assignmentPeriodId" in right
        ? `assignment:${right.assignmentPeriodId}`
        : `reporting-relation:${right.reportingRelationId}`

    return (
      left.managerEmployeeId.localeCompare(right.managerEmployeeId) ||
      left.organizationUnitId.localeCompare(right.organizationUnitId) ||
      leftSource.localeCompare(rightSource)
    )
  }

  private static compareResponsibilities(
    this: void,
    left: OrgResponsibilityPeriod,
    right: OrgResponsibilityPeriod,
  ): number {
    return (
      left.employeeId.localeCompare(right.employeeId) ||
      left.organizationUnitId.localeCompare(right.organizationUnitId) ||
      left.responsibilityType.localeCompare(right.responsibilityType) ||
      left.periodId.localeCompare(right.periodId)
    )
  }
}
