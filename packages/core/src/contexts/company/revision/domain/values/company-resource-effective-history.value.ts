import { CompanyRevisionSeriesValue } from "@open-base/core/company/revision/domain/values/company-revision-series.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceHistoryIndexValue } from "@open-base/core/company/revision/domain/values/company-resource-history-index.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"

type HistoricalResource = CompanyResourceDraft & Readonly<{ correctsRevision?: number | null }>
type Props = Readonly<{
  resources: ReadonlyArray<ResourceRevisionValue>
}>

/** 原履歴の版と期間を保全し、同じ発効日の訂正後の属性を検証する。 */
export class CompanyResourceEffectiveHistoryValue {
  readonly resources: ReadonlyArray<ResourceRevisionValue>
  private constructor(props: Props) {
    this.resources = props.resources
    Object.freeze(this)
  }

  static create(
    history: ReadonlyArray<HistoricalResource>,
  ): CompanyResourceEffectiveHistoryValue | CompanyResourceValidationError {
    const index = CompanyResourceHistoryIndexValue.create(history)

    if (index === null) {
      return new CompanyResourceValidationError("invalid_revision")
    }

    const resources: ResourceRevisionValue[] = []

    for (const group of index.groups) {
      const series = new CompanyRevisionSeriesValue({
        versions: group,
        unit: group[0]?.type === "organization-unit" ? "resource" : "effective-date",
        correctsRevision: (version) => version.correctsRevision,
      })

      for (const resource of series.versions.toSorted((left, right) =>
        left.effectiveFrom.localeCompare(right.effectiveFrom),
      )) {
        const entity = ResourceRevisionValue.restore(resource)

        if (entity instanceof Error) {
          return entity
        }

        resources.push(entity)
      }
    }

    for (const resource of index.ordered) {
      const replacement = index.latestOnSameDate(resource)

      if (replacement === undefined) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      const envelope = ResourceRevisionValue.restore({
        ...resource,
        attributes: replacement.attributes,
      })

      if (envelope instanceof Error) {
        return envelope
      }
    }

    return new CompanyResourceEffectiveHistoryValue({ resources: Object.freeze(resources) })
  }
}
