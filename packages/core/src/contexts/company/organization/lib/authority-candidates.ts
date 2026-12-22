import {
  type OrgAssignmentPeriod,
  type OrgResponsibilityPeriod,
} from "@open-base/core/company/workforce/lib/workforce-schedule"
import {
  type OrganizationalAuthorityManagementEdgeEvidence,
  type OrganizationalAuthorityProjection,
  type OrganizationalAuthorityCriterion,
  type OrganizationalAuthorityEvidence,
} from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { type OrganizationalAuthorityCandidateEvidence } from "@open-base/core/company/organization/domain/values/organizational-authority-candidate-evidence.value"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import {
  type WorkforceStateProps,
  WorkforceStateValue,
} from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import { authorityEvidence } from "@open-base/core/company/organization/lib/authority-evidence"

function compareOrganizationalAuthorityAssignments(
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

function compareOrganizationalAuthorityManagementRelations(
  this: void,
  left: OrganizationalAuthorityManagementEdgeEvidence,
  right: OrganizationalAuthorityManagementEdgeEvidence,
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

function compareOrganizationalAuthorityResponsibilities(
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

function listOrganizationalAuthorityManagementChainCandidates(props: {
  managementRelations: OrganizationalAuthorityProjection["managementRelations"]
  subjectEmployeeId: EmployeeId
}): ReadonlyArray<OrganizationalAuthorityCandidateEvidence> {
  const edgesByEmployee = new Map<EmployeeId, OrganizationalAuthorityManagementEdgeEvidence[]>()
  for (const relation of props.managementRelations.toSorted(
    compareOrganizationalAuthorityManagementRelations,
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
  const candidates: OrganizationalAuthorityCandidateEvidence[] = []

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

export function resolveOrganizationalAuthorityCriterion(props: {
  criterion: OrganizationalAuthorityCriterion
  statesByEmployee: ReadonlyMap<EmployeeId, WorkforceStateProps>
  managementRelations: OrganizationalAuthorityProjection["managementRelations"]
  subjectEmployeeId: EmployeeId | null
  asOf: OrganizationalAuthorityProjection["snapshot"]["asOf"]
}): ReadonlyArray<OrganizationalAuthorityCandidateEvidence> {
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
      : WorkforceStateValue.assignments(subject).toSorted(compareOrganizationalAuthorityAssignments)

  if (props.criterion.kind === "direct_manager") {
    return props.managementRelations
      .filter((relation) => relation.employeeId === props.subjectEmployeeId)
      .toSorted(compareOrganizationalAuthorityManagementRelations)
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
    .toSorted(compareOrganizationalAuthorityResponsibilities)
  if (props.criterion.kind === "subject_organization_manager") {
    return subjectAssignments.flatMap((assignment) =>
      responsibilities
        .filter(
          (responsibility) =>
            responsibility.responsibilityType === "MANAGER" &&
            responsibility.organizationUnitId === assignment.organizationUnitId,
        )
        .map(
          (responsibility): OrganizationalAuthorityCandidateEvidence => ({
            employeeId: responsibility.employeeId,
            evidence: {
              kind: "organization_manager",
              scope: "subject",
              subjectAssignment: authorityEvidence.toOrganizationalAuthorityAssignmentEvidence(
                assignment,
                props.asOf,
              ),
              responsibility: authorityEvidence.toOrganizationalAuthorityResponsibilityEvidence(
                responsibility,
                props.asOf,
              ),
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
        (responsibility): OrganizationalAuthorityCandidateEvidence => ({
          employeeId: responsibility.employeeId,
          evidence: {
            kind: "organization_manager",
            scope: "target",
            subjectAssignment: null,
            responsibility: authorityEvidence.toOrganizationalAuthorityResponsibilityEvidence(
              responsibility,
              props.asOf,
            ),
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
        (responsibility): OrganizationalAuthorityCandidateEvidence => ({
          employeeId: responsibility.employeeId,
          evidence: {
            kind: "responsibility",
            responsibility: authorityEvidence.toOrganizationalAuthorityResponsibilityEvidence(
              responsibility,
              props.asOf,
            ),
          },
        }),
      )
  }
  if (props.subjectEmployeeId === null) {
    return []
  }

  return listOrganizationalAuthorityManagementChainCandidates({
    managementRelations: props.managementRelations,
    subjectEmployeeId: props.subjectEmployeeId,
  })
}
