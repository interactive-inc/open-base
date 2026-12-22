import { licenseChange } from "@open-base/core/asset/license/lib/license-constraints"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  unit: string
  seats: number
  renews_on: string | null
  owner_id: string
  contract: { id: string; revision: number; counterparty_id: string } | null
  action: "register" | "amend" | "end"
  reason?: string | undefined
}>

export class LicenseChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly unit
  readonly seats
  readonly renews_on
  readonly owner_id
  readonly contract
  readonly action
  readonly reason?

  constructor(props: Props) {
    const change = licenseChange.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.name = change.name
    this.unit = change.unit
    this.seats = change.seats
    this.renews_on = change.renews_on
    this.owner_id = change.owner_id
    this.contract = change.contract
    this.action = change.action
    this.reason = change.reason
    Object.freeze(this.contract)
    Object.freeze(this)
  }
}
