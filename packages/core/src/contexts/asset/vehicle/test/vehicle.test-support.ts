import type { VehicleChangeValue } from "@open-base/core/asset/vehicle/domain/values/vehicle-change.value"

export const today = "2027-04-10"
export const vehicleId = "b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1"

type Fields = ConstructorParameters<typeof VehicleChangeValue>[0]

/** 登録番号は実在しない架空の値。 */
export function vehicleOf(patch: Partial<Fields> = {}): Fields {
  return {
    id: vehicleId,
    expected_revision: 0,
    registration_number: "SAMPLE 000 X 00-01",
    kind: "automobile",
    name: "Invented sedan",
    capacity: 5,
    home_base: "Invented office",
    holding: "leased",
    holding_reference: "lease:sample-0001",
    inspection_expires_on: "2028-03-31",
    compulsory_insurance_expires_on: "2028-04-30",
    voluntary_insurance_expires_on: null,
    status: "in_service",
    effective_on: "2027-04-01",
    reason: null,
    ...patch,
  }
}
