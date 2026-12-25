import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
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
    const revisions = new Map<string, number>()
    const latest = new Map<string, HistoricalResource>()

    const ordered = history.toSorted(
      (a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id) || a.revision - b.revision,
    )

    for (const resource of ordered) {
      const key = JSON.stringify([resource.organizationId, resource.type, resource.id])

      if (resource.revision !== (revisions.get(key) ?? 0) + 1) {
        return new CompanyResourceValidationError("invalid_revision")
      }

      revisions.set(key, resource.revision)
      latest.set(JSON.stringify([key, resource.effectiveFrom]), resource)
    }

    const effective = CompanyResourceEffectivePeriodsValue.create({
      versions: ordered,
      corrections: ordered.flatMap((resource) =>
        resource.correctsRevision === undefined || resource.correctsRevision === null
          ? []
          : [
              {
                type: resource.type,
                id: resource.id,
                revision: resource.revision,
                correctsRevision: resource.correctsRevision,
              },
            ],
      ),
    })

    const resources: ResourceRevisionValue[] = []

    for (const resource of effective.versions) {
      const entity = ResourceRevisionValue.restore(resource)

      if (entity instanceof Error) {
        return entity
      }

      resources.push(entity)
    }

    for (const resource of ordered) {
      const replacement = latest.get(
        JSON.stringify([
          JSON.stringify([resource.organizationId, resource.type, resource.id]),
          resource.effectiveFrom,
        ]),
      )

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
