import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import type { CompanyResponsibilitySource } from "@open-base/core/company/organization/domain/values/company-responsibility-source.value"

type Segment = Readonly<
  CompanyResponsibilitySource &
    Pick<OrgResponsibilityPeriod, "startsOn" | "endsOn"> & { resourceRevision: number }
>

type CreateProps = Readonly<{
  history: ReadonlyArray<ResourceRevisionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
  source: CompanyResponsibilitySource
}>

type Props = Readonly<{
  segments: ReadonlyArray<Segment>
}>

/** 接続済み責務の所有者を固定し、全改訂から訂正を除いた有効な期間を復元する。 */
export class CompanyResponsibilityResourceTimelineValue {
  readonly segments: ReadonlyArray<Segment>
  private constructor(props: Props) {
    this.segments = props.segments
    Object.freeze(this)
  }

  static create(props: CreateProps): CompanyResponsibilityResourceTimelineValue | Error {
    const ordered = props.history.toSorted((left, right) => left.revision - right.revision)
    const first = ordered[0]

    if (
      first === undefined ||
      ordered.some(
        (resource, index) =>
          resource.type !== "responsibility-assignment" ||
          resource.id !== first.id ||
          !new CompanyOrganizationIdValue({ id: resource.organizationId }).isDefault ||
          resource.revision !== index + 1 ||
          resource.readText("holderType") !== "employee" ||
          resource.readText("holderId") !== props.source.employeeId ||
          resource.readText("responsibilityId") !== props.source.responsibilityId ||
          resource.readText("authorityScopeId") !== props.source.authorityScopeId,
      )
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const segments = CompanyResourceEffectivePeriodsValue.create({
      versions: ordered,
      corrections: props.corrections,
    }).periods.map((period) =>
      Object.freeze({
        ...props.source,
        startsOn: period.startsOn,
        endsOn: period.endsOn,
        resourceRevision: period.version.revision,
      }),
    )

    return new CompanyResponsibilityResourceTimelineValue({ segments: Object.freeze(segments) })
  }
}
