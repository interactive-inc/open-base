import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import type { ReferencePeriod } from "@open-base/core/company/revision/domain/values/reference-period.value"
import { CompanyTenureTimelineValue } from "@open-base/core/company/organization/domain/values/company-tenure-timeline.value"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { CompanyReportingRelationTimelineValue } from "@open-base/core/company/organization/domain/values/company-reporting-relation-timeline.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { OrganizationStructureValue } from "@open-base/core/company/organization/domain/values/organization-structure.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

type Props = Readonly<{
  /** 変更前の、資源ごとに最も新しい有効な版。 */
  currentResources: ReadonlyArray<ResourceRevisionValue>
  change: CompanyChangeValue
  /** 変更前の指揮命令の全ての版。 */
  reportingHistory: ReadonlyArray<ResourceRevisionValue>
  /** 変更前の、任期を持つ記録の全ての版。 */
  tenureHistory: ReadonlyArray<ResourceRevisionValue>
  /** 有効な記録と変更が指す資源の、変更前の版の期間。 */
  references: ReadonlyArray<ReferencePeriod>
  /** 変更前に保存した訂正。 */
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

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

    return (resource: ResourceRevisionValue, type: ResourceRevisionValue["type"], id: string) => {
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
    type: ResourceRevisionValue["type"],
  ): ReadonlyArray<ResourceRevisionValue> {
    return resources.filter((resource) => resource.type === type && resource.state === "active")
  }

  /** Generic Company resourcesの変更後全体を、組織・配属・指揮命令・権限の横断規則で検証する。 */
  validate(props: Props): CompanyResourceValidationError | null {
    const corrections = [...props.corrections, ...props.change.corrections]

    const hasContainingResource = this.indexReferencePeriods([
      ...props.references,
      ...props.currentResources,
      ...props.change.resources,
    ])

    const merged = new Map(
      props.currentResources.map((resource) => [`${resource.type}\u0000${resource.id}`, resource]),
    )

    for (const resource of props.change.resources) {
      merged.set(`${resource.type}\u0000${resource.id}`, resource)
    }

    const resources = [...merged.values()]

    const organizationUnitResources = resources.filter(
      (resource) => resource.type === "organization-unit",
    )

    const units = organizationUnitResources.map((resource) =>
      OrganizationUnitPeriodValue.fromResource(resource),
    )

    if (units.some((unit) => unit === null)) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const structure = OrganizationStructureValue.restore({
      revision: props.change.expectedRevision + 1,
      asOf: CalendarDateValue.restore("1970-01-01"),
      units: units.filter((unit) => unit !== null),
    })

    if (!(structure instanceof OrganizationStructureValue)) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const activeUnits = organizationUnitResources.filter((resource) => resource.state === "active")

    for (const assignment of this.activeResourcesOfType(resources, "assignment")) {
      const employeeId = assignment.readText("employeeId")
      const employmentId = assignment.readText("employmentId")
      const organizationUnitId = assignment.readText("organizationUnitId")
      const assignmentType = assignment.readText("assignmentType")

      if (
        employeeId === null ||
        employmentId === null ||
        organizationUnitId === null ||
        (assignmentType !== "PRIMARY" && assignmentType !== "CONCURRENT") ||
        !this.hasContainingOrganizationUnit(assignment, organizationUnitId, activeUnits)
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
      ...props.reportingHistory,
      ...props.change.resources.filter((resource) => resource.type === "reporting-relation"),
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

    for (const assignment of this.activeResourcesOfType(resources, "office-assignment")) {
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

    for (const assignment of this.activeResourcesOfType(resources, "responsibility-assignment")) {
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
    }

    for (const membership of this.activeResourcesOfType(resources, "collective-body-membership")) {
      const collectiveBodyId = membership.readText("collectiveBodyId")
      const employeeId = membership.readText("employeeId")

      if (
        collectiveBodyId === null ||
        employeeId === null ||
        !hasContainingResource(membership, "collective-body", collectiveBodyId) ||
        !hasContainingResource(membership, "employee", employeeId)
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    const tenureHistory = [...props.tenureHistory, ...props.change.resources]

    const previousTenures = CompanyTenureTimelineValue.create({
      history: props.tenureHistory,
      corrections: props.corrections,
    })

    // 直した後の版だけを比べると、取り消した記録の過去の任期を見落とす。
    if (
      CompanyTenureTimelineValue.create({ history: tenureHistory, corrections }).hasNewOverlap(
        previousTenures,
      )
    ) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const assignmentPeriods = CompanyResourceEffectivePeriodsValue.create({
      versions: tenureHistory.filter((resource) => resource.type === "assignment"),
      corrections,
    }).periods

    for (const authority of this.activeResourcesOfType(resources, "organizational-authority")) {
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
        !new HalfOpenPeriod({
          startsOn: authority.effectiveFrom,
          endsOn: authority.effectiveTo,
        }).isCoveredBy(
          assignmentPeriods.filter(
            (period) =>
              period.version.readText("employeeId") === employeeId &&
              period.version.readText("employmentId") === employmentId &&
              (scopeType !== "organization-unit" ||
                period.version.readText("organizationUnitId") === scopeId),
          ),
        )
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    return null
  }
}
