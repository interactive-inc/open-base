import type { ReferencePeriod } from "@open-base/core/company/revision/domain/values/reference-period.value"
import { projectOrganizationUnit } from "@open-base/core/company/organization/lib/organization-unit-projection"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { CompanyReportingRelationTimelineValue } from "@open-base/core/company/organization/domain/values/company-reporting-relation-timeline.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { OrganizationStructureValue } from "@open-base/core/company/organization/domain/values/organization-structure.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { orgAssignmentTypes } from "@open-base/core/company/workforce/lib/org-assignment-type"
import type { CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"

export class CompanyOrganizationService {
  private hasContainingOrganizationUnit(
    resource: ResourceRevisionValue,
    organizationUnitId: string,
    activeUnits: ReadonlyArray<ResourceRevisionValue>,
  ): boolean {
    return new HalfOpenPeriod({
      startsOn: resource.effectiveFrom,
      endsOn: resource.effectiveTo,
    }).isCoveredBy(
      activeUnits
        .filter((unit) => unit.readText("organizationUnitId") === organizationUnitId)
        .map((unit) => ({ startsOn: unit.effectiveFrom, endsOn: unit.effectiveTo })),
    )
  }

  /** 同じ発効日の訂正では最新の版を採用する。次の発効日（取消を含む）で前の期間を閉じる。 */
  private indexReferencePeriods(versions: readonly ReferencePeriod[]) {
    const index = new Map<string, Map<string, ReferencePeriod>>()

    for (const version of versions) {
      const key = JSON.stringify([version.organizationId, version.type, version.id])
      const timeline = index.get(key) ?? new Map<string, ReferencePeriod>()
      const previous = timeline.get(version.effectiveFrom)

      if (!previous || previous.revision < version.revision) {
        timeline.set(version.effectiveFrom, version)
      }

      index.set(key, timeline)
    }

    return (resource: ResourceRevisionValue, type: CompanyResourceType, id: string) => {
      const timeline = index.get(JSON.stringify([resource.organizationId, type, id]))

      if (!timeline) {
        return false
      }

      const versions = [...timeline.values()].toSorted((a, b) =>
        a.effectiveFrom.localeCompare(b.effectiveFrom),
      )

      const active = versions.flatMap((version, i) => {
        if (version.state !== "active") {
          return []
        }

        const next = versions[i + 1]?.effectiveFrom
        const end = version.effectiveTo

        return [
          { startsOn: version.effectiveFrom, endsOn: next && (!end || next < end) ? next : end },
        ]
      })

      return new HalfOpenPeriod({
        startsOn: resource.effectiveFrom,
        endsOn: resource.effectiveTo,
      }).isCoveredBy(active)
    }
  }

  private activeResourcesOfType(
    resources: ReadonlyArray<ResourceRevisionValue>,
    type: CompanyResourceType,
  ): ReadonlyArray<ResourceRevisionValue> {
    return resources.filter((resource) => resource.type === type && resource.state === "active")
  }

  /** Generic Company resourcesの変更後全体を、組織・配属・指揮命令・権限の横断規則で検証する。 */
  validate(
    currentResources: ReadonlyArray<ResourceRevisionValue>,
    change: CompanyChangeValue,
    reportingHistory: ReadonlyArray<ResourceRevisionValue>,
    periods: readonly ReferencePeriod[] = [],
  ): CompanyResourceValidationError | null {
    const hasContainingResource = this.indexReferencePeriods([
      ...periods,
      ...currentResources,
      ...change.resources,
    ])

    const merged = new Map(
      currentResources.map((resource) => [`${resource.type}\u0000${resource.id}`, resource]),
    )

    for (const resource of change.resources) {
      merged.set(`${resource.type}\u0000${resource.id}`, resource)
    }

    const resources = [...merged.values()]

    const organizationUnitResources = resources.filter(
      (resource) => resource.type === "organization-unit",
    )

    const units = organizationUnitResources.map((resource) => projectOrganizationUnit(resource))

    if (units.some((unit) => unit === null)) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const structure = OrganizationStructureValue.restore({
      revision: change.expectedRevision + 1,
      asOf: CalendarDateValue.restore("1970-01-01"),
      units: units.filter((unit) => unit !== null),
    })

    if (!(structure instanceof OrganizationStructureValue)) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const activeUnits = organizationUnitResources.filter((resource) => resource.state === "active")

    const assignments = resources.filter(
      (resource) => resource.type === "assignment" && resource.state === "active",
    )

    for (const assignment of assignments) {
      const employeeId = assignment.readText("employeeId")
      const employmentId = assignment.readText("employmentId")
      const organizationUnitId = assignment.readText("organizationUnitId")
      const assignmentType = assignment.readText("assignmentType")

      if (
        employeeId === null ||
        employmentId === null ||
        organizationUnitId === null ||
        assignmentType === null ||
        !orgAssignmentTypes.includes(assignmentType as (typeof orgAssignmentTypes)[number]) ||
        !this.hasContainingOrganizationUnit(assignment, organizationUnitId, activeUnits)
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }

      if (
        assignmentType === "PRIMARY" &&
        assignments.some(
          (candidate) =>
            candidate.id !== assignment.id &&
            candidate.readText("employeeId") === employeeId &&
            candidate.readText("assignmentType") === "PRIMARY" &&
            candidate.overlaps(assignment),
        )
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    for (const relation of resources.filter(
      (resource) => resource.type === "reporting-relation" && resource.state === "active",
    )) {
      const employeeId = relation.readText("employeeId")
      const managerEmployeeId = relation.readText("managerEmployeeId")
      const organizationUnitId = relation.readText("organizationUnitId")

      if (
        employeeId === null ||
        managerEmployeeId === null ||
        organizationUnitId === null ||
        employeeId === managerEmployeeId ||
        !this.hasContainingOrganizationUnit(relation, organizationUnitId, activeUnits)
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    const reportingTimeline = CompanyReportingRelationTimelineValue.create([
      ...reportingHistory,
      ...change.resources.filter((resource) => resource.type === "reporting-relation"),
    ])

    if (reportingTimeline instanceof Error || reportingTimeline.hasManagementCycle()) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    for (const office of this.activeResourcesOfType(resources, "organizational-office")) {
      const organizationUnitId = office.readText("organizationUnitId")
      const positionId = office.readText("positionId")

      if (
        organizationUnitId === null ||
        positionId === null ||
        !this.hasContainingOrganizationUnit(office, organizationUnitId, activeUnits) ||
        !hasContainingResource(office, "position", positionId)
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    const officeAssignments = this.activeResourcesOfType(resources, "office-assignment")

    for (const assignment of officeAssignments) {
      const employeeId = assignment.readText("employeeId")
      const employmentId = assignment.readText("employmentId")
      const officeId = assignment.readText("organizationalOfficeId")

      if (
        employeeId === null ||
        employmentId === null ||
        officeId === null ||
        !hasContainingResource(assignment, "employee", employeeId) ||
        !hasContainingResource(assignment, "employment", employmentId) ||
        !hasContainingResource(assignment, "organizational-office", officeId)
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }

      if (
        officeAssignments.some(
          (candidate) =>
            candidate.id !== assignment.id &&
            candidate.readText("organizationalOfficeId") === officeId &&
            candidate.overlaps(assignment),
        )
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    for (const scope of this.activeResourcesOfType(resources, "authority-scope")) {
      const scopeType = scope.readText("scopeType")

      if (
        scopeType === "organization-unit" ||
        scopeType === "legal-entity" ||
        scopeType === "site" ||
        scopeType === "workplace"
      ) {
        const scopeId = scope.readText("scopeId")

        const contained =
          scopeId !== null &&
          (scopeType === "organization-unit"
            ? this.hasContainingOrganizationUnit(scope, scopeId, activeUnits)
            : hasContainingResource(scope, scopeType, scopeId))

        if (!contained) {
          return new CompanyResourceValidationError("invalid_organization")
        }
      }
    }

    const responsibilityAssignments = this.activeResourcesOfType(
      resources,
      "responsibility-assignment",
    )

    for (const assignment of responsibilityAssignments) {
      const responsibilityId = assignment.readText("responsibilityId")
      const holderType = assignment.readText("holderType")
      const holderId = assignment.readText("holderId")
      const authorityScopeId = assignment.readNullableText("authorityScopeId")

      const holderResourceType =
        holderType === "employee"
          ? "employee"
          : holderType === "organizational-office"
            ? "organizational-office"
            : holderType === "collective-body"
              ? "collective-body"
              : null

      if (
        responsibilityId === null ||
        holderId === null ||
        holderResourceType === null ||
        authorityScopeId === undefined ||
        !hasContainingResource(assignment, "responsibility", responsibilityId) ||
        !hasContainingResource(assignment, holderResourceType, holderId) ||
        (authorityScopeId !== null &&
          !hasContainingResource(assignment, "authority-scope", authorityScopeId))
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }

      if (
        responsibilityAssignments.some(
          (candidate) =>
            candidate.id !== assignment.id &&
            candidate.readText("responsibilityId") === responsibilityId &&
            candidate.readText("holderType") === holderType &&
            candidate.readText("holderId") === holderId &&
            candidate.readNullableText("authorityScopeId") === authorityScopeId &&
            candidate.overlaps(assignment),
        )
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    const memberships = this.activeResourcesOfType(resources, "collective-body-membership")

    for (const membership of memberships) {
      const collectiveBodyId = membership.readText("collectiveBodyId")
      const employeeId = membership.readText("employeeId")

      if (
        collectiveBodyId === null ||
        employeeId === null ||
        !hasContainingResource(membership, "collective-body", collectiveBodyId) ||
        !hasContainingResource(membership, "employee", employeeId) ||
        memberships.some(
          (candidate) =>
            candidate.id !== membership.id &&
            candidate.readText("collectiveBodyId") === collectiveBodyId &&
            candidate.readText("employeeId") === employeeId &&
            candidate.overlaps(membership),
        )
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    for (const authority of resources.filter(
      (resource) => resource.type === "organizational-authority" && resource.state === "active",
    )) {
      const employeeId = authority.readText("employeeId")
      const employmentId = authority.readText("employmentId")
      const scopeType = authority.readText("scopeType")
      const scopeId = authority.readText("scopeId")
      const authorityType = authority.readText("authority")

      if (
        employeeId === null ||
        employmentId === null ||
        (scopeType !== "organization-unit" && scopeType !== "authority-scope") ||
        scopeId === null ||
        authorityType === null ||
        (scopeType === "organization-unit"
          ? !this.hasContainingOrganizationUnit(authority, scopeId, activeUnits)
          : !hasContainingResource(authority, "authority-scope", scopeId)) ||
        !assignments.some(
          (assignment) =>
            assignment.readText("employeeId") === employeeId &&
            assignment.readText("employmentId") === employmentId &&
            (scopeType !== "organization-unit" ||
              assignment.readText("organizationUnitId") === scopeId) &&
            assignment.containsPeriod(authority),
        )
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    return null
  }
}
