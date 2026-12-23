import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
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
    const effective = new Map<string, HistoricalResource>()

    const ordered = history.toSorted(
      (a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id) || a.revision - b.revision,
    )

    for (const resource of ordered) {
      const key = JSON.stringify([resource.organizationId, resource.type, resource.id])

      if (resource.revision !== (revisions.get(key) ?? 0) + 1) {
        return new CompanyResourceValidationError("invalid_revision")
      }

      revisions.set(key, resource.revision)
      effective.set(JSON.stringify([key, resource.effectiveFrom]), resource)
    }

    const correctedRevisions = new Set(
      ordered.flatMap((resource) =>
        resource.correctsRevision === undefined || resource.correctsRevision === null
          ? []
          : [
              JSON.stringify([
                resource.organizationId,
                resource.type,
                resource.id,
                resource.correctsRevision,
              ]),
            ],
      ),
    )

    const resources: ResourceRevisionValue[] = []

    for (const resource of effective.values()) {
      if (
        correctedRevisions.has(
          JSON.stringify([resource.organizationId, resource.type, resource.id, resource.revision]),
        ) ||
        (resource.state === "void" && resource.correctsRevision != null)
      ) {
        continue
      }

      const entity = ResourceRevisionValue.create(resource)

      if (entity instanceof Error) {
        return entity
      }

      resources.push(entity)
    }

    for (const resource of ordered) {
      const replacement = effective.get(
        JSON.stringify([
          JSON.stringify([resource.organizationId, resource.type, resource.id]),
          resource.effectiveFrom,
        ]),
      )

      if (replacement === undefined) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      const envelope = ResourceRevisionValue.create({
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
