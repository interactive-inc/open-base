import { OfferingChangeValue } from "@open-base/core/catalog/offering/domain/values/offering-change.value"

type Props = Readonly<{
  id: string
  expectedRevision: number
  name: string
  code: string
  type: "product" | "service"
  status: "active" | "inactive"
  availableFrom: string | undefined
  availableThrough: string | undefined
  plans:
    | {
        id: string
        name: string
        prices: {
          currency: string
          amount_minor: number
          starts_on: string
          ends_on: string | null
        }[]
      }[]
    | undefined
  reason: string | undefined
}>

export class OfferingEntity {
  readonly id
  readonly expectedRevision
  readonly name
  readonly code
  readonly type
  readonly status
  readonly availableFrom
  readonly availableThrough
  readonly plans
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.name = props.name
    this.code = props.code
    this.type = props.type
    this.status = props.status
    this.availableFrom = props.availableFrom
    this.availableThrough = props.availableThrough
    this.plans = props.plans
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 記録した版が、その依頼を記録したものか。同じ依頼の再送を見分ける。 */
  static isSame(recorded: OfferingChangeValue, change: OfferingChangeValue): boolean {
    return (
      JSON.stringify(new OfferingChangeValue(recorded)) ===
      JSON.stringify(new OfferingChangeValue(change))
    )
  }

  static change(previous: OfferingChangeValue | null, input: OfferingChangeValue) {
    const command = new OfferingChangeValue(input)

    if (
      previous
        ? previous.id !== command.id || previous.expected_revision + 1 !== command.expected_revision
        : command.expected_revision !== 0
    ) {
      return null
    }

    if (previous && previous.type !== command.type) {
      return null
    }

    return new OfferingEntity({
      id: command.id,
      expectedRevision: command.expected_revision,
      name: command.name,
      code: command.code,
      type: command.type,
      status: command.status,
      availableFrom: command.available_from,
      availableThrough: command.available_through,
      plans: command.plans,
      reason: command.reason,
    })
  }
}
