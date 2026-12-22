import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/lib/workforce-schedule"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

export type CompanyResponsibilitySource = Readonly<{
  employeeId: OrgResponsibilityPeriod["employeeId"]
  employmentId: OrgResponsibilityPeriod["employmentId"]
  organizationUnitId: OrgResponsibilityPeriod["organizationUnitId"]
  responsibilityType: OrgResponsibilityPeriod["responsibilityType"]
  responsibilityId: string
  authorityScopeId: string
}>
type Segment = Readonly<
  CompanyResponsibilitySource &
    Pick<OrgResponsibilityPeriod, "startsOn" | "endsOn"> & { resourceRevision: number }
>
type Props = Readonly<{
  segments: ReadonlyArray<Segment>
}>

/** 接続済み責務の所有者を固定し、全改訂から有効な期間を復元する。 */
export class CompanyResponsibilityResourceTimelineValue {
  readonly segments: ReadonlyArray<Segment>
  private constructor(props: Props) {
    this.segments = props.segments
    Object.freeze(this)
  }

  static create(
    history: ReadonlyArray<ResourceRevisionValue>,
    source: CompanyResponsibilitySource,
  ): CompanyResponsibilityResourceTimelineValue | Error {
    const ordered = history.toSorted((left, right) => left.revision - right.revision)
    const first = ordered[0]

    if (
      first === undefined ||
      ordered.some(
        (resource, index) =>
          resource.type !== "responsibility-assignment" ||
          resource.id !== first.id ||
          resource.organizationId !== COMPANY_DEFAULT_ORGANIZATION_ID ||
          resource.revision !== index + 1 ||
          resource.readText("holderType") !== "employee" ||
          resource.readText("holderId") !== source.employeeId ||
          resource.readText("responsibilityId") !== source.responsibilityId ||
          resource.readText("authorityScopeId") !== source.authorityScopeId,
      )
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const latest = new Map(ordered.map((resource) => [resource.effectiveFrom, resource]))

    const effective = [...latest.values()].toSorted((left, right) =>
      left.effectiveFrom.localeCompare(right.effectiveFrom),
    )

    const segments: Segment[] = []

    for (const entry of effective.entries()) {
      if (entry[1].state === "void") {
        continue
      }

      const nextStart = effective[entry[0] + 1]?.effectiveFrom ?? null

      segments.push(
        Object.freeze({
          ...source,
          startsOn: entry[1].effectiveFrom,
          endsOn:
            nextStart !== null &&
            (entry[1].effectiveTo === null || nextStart < entry[1].effectiveTo)
              ? nextStart
              : entry[1].effectiveTo,
          resourceRevision: entry[1].revision,
        }),
      )
    }

    return new CompanyResponsibilityResourceTimelineValue({ segments: Object.freeze(segments) })
  }
}
