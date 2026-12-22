import { vehicleChange } from "@open-base/core/asset/vehicle/lib/vehicle-constraints"

type Props = Readonly<{
  id: string
  expected_revision: number
  registration_number: string
  kind: "automobile" | "large_motorcycle" | "standard_motorcycle" | "moped"
  name: string
  capacity: number
  home_base: string
  holding: "other" | "owned" | "leased"
  holding_reference: string | null
  inspection_expires_on: string | null
  compulsory_insurance_expires_on: string | null
  voluntary_insurance_expires_on: string | null
  status: "in_service" | "out_of_service" | "disposed"
  effective_on: string
  reason: string | null
}>

export class VehicleChangeValue {
  readonly id
  readonly expected_revision
  readonly registration_number
  readonly kind
  readonly name
  readonly capacity
  readonly home_base
  readonly holding
  readonly holding_reference
  readonly inspection_expires_on
  readonly compulsory_insurance_expires_on
  readonly voluntary_insurance_expires_on
  readonly status
  readonly effective_on
  readonly reason

  constructor(props: Props) {
    const change = vehicleChange.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.registration_number = change.registration_number
    this.kind = change.kind
    this.name = change.name
    this.capacity = change.capacity
    this.home_base = change.home_base
    this.holding = change.holding
    this.holding_reference = change.holding_reference
    this.inspection_expires_on = change.inspection_expires_on
    this.compulsory_insurance_expires_on = change.compulsory_insurance_expires_on
    this.voluntary_insurance_expires_on = change.voluntary_insurance_expires_on
    this.status = change.status
    this.effective_on = change.effective_on
    this.reason = change.reason
    Object.freeze(this)
  }
}
