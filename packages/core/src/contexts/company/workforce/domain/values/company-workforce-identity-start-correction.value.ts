import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyResourceEffectiveHistoryValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-history.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"

type HistoricalIdentity = CompanyResourceDraft & Readonly<{ correctsRevision?: number | null }>
type Props = Readonly<{
  resources: ReadonlyArray<CompanyResourceDraft>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

/** 確認済みの入社日より後に始まる Person / Employee の初期期間を、追記で拡張する。 */
export class CompanyWorkforceIdentityStartCorrectionValue {
  readonly resources: ReadonlyArray<CompanyResourceDraft>
  readonly corrections: ReadonlyArray<CompanyResourceCorrection>

  private constructor(props: Props) {
    this.resources = Object.freeze([...props.resources])
    this.corrections = Object.freeze([...props.corrections])
    Object.freeze(this)
  }

  static create(
    history: ReadonlyArray<HistoricalIdentity>,
    startsOn: CalendarDate,
  ): CompanyWorkforceIdentityStartCorrectionValue | CompanyResourceValidationError {
    const first = history[0]

    if (first === undefined || (first.type !== "person" && first.type !== "employee")) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    if (
      history.some(
        (resource, index) =>
          resource.organizationId !== first.organizationId ||
          resource.type !== first.type ||
          resource.id !== first.id ||
          resource.revision !== index + 1,
      )
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const effective = CompanyResourceEffectiveHistoryValue.create(history)

    if (effective instanceof Error) {
      return effective
    }

    const current = effective.resources.toSorted(
      (left, right) =>
        left.effectiveFrom.localeCompare(right.effectiveFrom) || left.revision - right.revision,
    )

    const firstActive = current[0]

    if (firstActive === undefined) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    if (firstActive.effectiveFrom <= startsOn) {
      return new CompanyWorkforceIdentityStartCorrectionValue({ resources: [], corrections: [] })
    }

    if (current.some((resource) => resource.state !== "active")) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const resources = current.map((resource, index) => ({
      ...resource.toProps(),
      revision: history.length + index + 1,
      effectiveFrom: index === 0 ? startsOn : resource.effectiveFrom,
    }))

    const corrections = current.map((resource, index) => ({
      type: resource.type,
      id: resource.id,
      revision: history.length + index + 1,
      correctsRevision: resource.revision,
    }))

    const after = CompanyResourceEffectiveHistoryValue.create([
      ...history,
      ...resources.map((resource, index) => ({
        ...resource,
        correctsRevision: corrections[index]?.correctsRevision,
      })),
    ])

    if (
      after instanceof Error ||
      after.resources.length !== current.length ||
      after.resources.toSorted((left, right) =>
        left.effectiveFrom.localeCompare(right.effectiveFrom),
      )[0]?.effectiveFrom !== startsOn
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    return new CompanyWorkforceIdentityStartCorrectionValue({ resources, corrections })
  }
}
