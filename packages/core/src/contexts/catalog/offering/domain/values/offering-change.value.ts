import { offeringChange } from "@open-base/core/catalog/offering/lib/offering-constraints"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  code: string
  type: "service" | "product"
  status: "active" | "inactive"
  available_from?: string | undefined
  available_through?: string | undefined
  plans?:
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
  reason?: string | undefined
}>

export class OfferingChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly code
  readonly type
  readonly status
  readonly available_from?
  readonly available_through?
  readonly plans?
  readonly reason?

  constructor(props: Props) {
    const change = offeringChange.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.name = change.name
    this.code = change.code
    this.type = change.type
    this.status = change.status
    this.available_from = change.available_from
    this.available_through = change.available_through
    this.plans = change.plans
    this.reason = change.reason

    for (const plan of this.plans ?? []) {
      for (const price of plan.prices) {
        Object.freeze(price)
      }

      Object.freeze(plan.prices)
      Object.freeze(plan)
    }

    Object.freeze(this.plans)
    Object.freeze(this)
  }
}
