import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResponsibilityResourceTimelineValue } from "@open-base/core/company/organization/domain/values/company-responsibility-resource-timeline.value"
import type { CompanyResponsibilitySource } from "@open-base/core/company/organization/domain/values/company-responsibility-source.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"

type CreateProps = Readonly<{
  resourceId: string
  source: CompanyResponsibilitySource
  history: ReadonlyArray<ResourceRevisionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
  periods: ReadonlyArray<OrgResponsibilityPeriod>
}>
type Props = Readonly<{
  resources: ReadonlyArray<ResourceRevisionValue>
}>

/** 発令後の責務期間を公開履歴へ記録し、過去の訂正と将来予約を保つ。 */
export class CompanyResponsibilityJournalChangeValue {
  readonly resources: ReadonlyArray<ResourceRevisionValue>
  private constructor(props: Props) {
    this.resources = props.resources
    Object.freeze(this)
  }

  static create(props: CreateProps): CompanyResponsibilityJournalChangeValue | Error {
    const history = props.history.toSorted((left, right) => left.revision - right.revision)

    if (history.some((resource) => resource.id !== props.resourceId)) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    if (
      history.length > 0 &&
      CompanyResponsibilityResourceTimelineValue.create({
        history,
        corrections: props.corrections,
        source: props.source,
      }) instanceof Error
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    if (
      props.periods.some(
        (period) =>
          period.employeeId !== props.source.employeeId ||
          period.employmentId !== props.source.employmentId ||
          period.organizationUnitId !== props.source.organizationUnitId ||
          period.responsibilityType !== props.source.responsibilityType ||
          (period.endsOn !== null && period.endsOn <= period.startsOn),
      )
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const effective = CompanyResourceEffectivePeriodsValue.create({
      versions: history,
      corrections: props.corrections,
    })

    const boundaries = [
      ...new Set(
        [
          ...history,
          ...props.periods.map((period) => ({
            effectiveFrom: period.startsOn,
            effectiveTo: period.endsOn,
          })),
        ]
          .flatMap((resource) => [resource.effectiveFrom, resource.effectiveTo])
          .filter((date) => date !== null),
      ),
    ].sort()

    const resources: ResourceRevisionValue[] = []

    for (const entry of boundaries.entries()) {
      const current = effective.versionOn(entry[1])

      const active = props.periods.filter(
        (period) => !period.isVoid && new HalfOpenPeriod(period).containsDate(entry[1]),
      )

      if (active.length > 1) {
        return new CompanyResourceValidationError("invalid_period")
      }

      const state = active.length === 0 ? "void" : "active"
      const end = boundaries[entry[0] + 1] ?? null

      if (
        current?.effectiveFrom === entry[1] &&
        current.effectiveTo === end &&
        current.state === state
      ) {
        continue
      }

      const resource = ResourceRevisionValue.create({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "responsibility-assignment",
        id: props.resourceId,
        revision: history.length + resources.length + 1,
        state,
        effectiveFrom: entry[1],
        effectiveTo: end,
        attributes: {
          responsibilityId: props.source.responsibilityId,
          holderType: "employee",
          holderId: props.source.employeeId,
          authorityScopeId: props.source.authorityScopeId,
          delegationAllowed: current?.attributes.delegationAllowed ?? false,
        },
      })

      if (resource instanceof Error) {
        return resource
      }

      resources.push(resource)
    }

    return new CompanyResponsibilityJournalChangeValue({ resources: Object.freeze(resources) })
  }
}
