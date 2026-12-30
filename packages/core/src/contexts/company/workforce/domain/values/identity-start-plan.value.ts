import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"

type Identity = Readonly<{ organizationId: string; type: string; id: string; revision: number }>
type Version = Identity &
  Readonly<{
    state: "active" | "void"
    effectiveFrom: string
    effectiveTo: string | null
    attributes: Readonly<Record<string, unknown>>
  }>
type Draft<T extends Version> = Readonly<{
  organizationId: string
  type: T["type"]
  id: string
  revision: number
  state: "active" | "void"
  effectiveFrom: T["effectiveFrom"]
  effectiveTo: T["effectiveTo"]
  attributes: T["attributes"]
}>
type Correction<T extends Version> = Readonly<{
  type: T["type"]
  id: string
  revision: number
  correctsRevision: number
}>
type Props<T extends Version> = Readonly<{
  resources: ReadonlyArray<Draft<T>>
  corrections: ReadonlyArray<Correction<T>>
}>

/** 人物・従業員の開始日を前へ広げる追記案。元の属性と以後の境界を残し、訂正先を版ごとに記録する。 */
export class IdentityStartPlanValue<T extends Version> {
  readonly resources
  readonly corrections

  private constructor(props: Props<T>) {
    this.resources = Object.freeze(props.resources)
    this.corrections = Object.freeze(props.corrections)
    Object.freeze(this)
  }

  static isIdentityHistory(history: ReadonlyArray<Identity>): boolean {
    const first = history[0]

    return (
      first !== undefined &&
      (first.type === "person" || first.type === "employee") &&
      history.every(
        (resource, index) =>
          resource.organizationId === first.organizationId &&
          resource.type === first.type &&
          resource.id === first.id &&
          resource.revision === index + 1,
      )
    )
  }

  static create<T extends Version>(
    props: Readonly<{
      effective: ReadonlyArray<T>
      previousRevision: number
      startsOn: T["effectiveFrom"]
    }>,
  ): IdentityStartPlanValue<T> | CompanyResourceValidationError {
    const current = props.effective.toSorted(
      (left, right) =>
        left.effectiveFrom.localeCompare(right.effectiveFrom) || left.revision - right.revision,
    )

    const first = current[0]

    if (first === undefined) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    if (first.effectiveFrom <= props.startsOn) {
      return new IdentityStartPlanValue<T>({ resources: [], corrections: [] })
    }

    if (current.some((resource) => resource.state !== "active")) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const resources = current.map((resource, index) => ({
      organizationId: resource.organizationId,
      type: resource.type,
      id: resource.id,
      revision: props.previousRevision + index + 1,
      state: resource.state,
      effectiveFrom: index === 0 ? props.startsOn : resource.effectiveFrom,
      effectiveTo: resource.effectiveTo,
      attributes: resource.attributes,
    }))

    const corrections = current.map((resource, index) => ({
      type: resource.type,
      id: resource.id,
      revision: props.previousRevision + index + 1,
      correctsRevision: resource.revision,
    }))

    return new IdentityStartPlanValue<T>({ resources, corrections })
  }

  /** 追記後に版を選び直しても、期間の数と最初の発効日が予定どおりかを確かめる。 */
  matches(after: ReadonlyArray<Readonly<{ effectiveFrom: string }>>): boolean {
    const start = this.resources[0]?.effectiveFrom

    return (
      start !== undefined &&
      after.length === this.resources.length &&
      after.some((version) => version.effectiveFrom === start) &&
      after.every((version) => version.effectiveFrom >= start)
    )
  }
}
