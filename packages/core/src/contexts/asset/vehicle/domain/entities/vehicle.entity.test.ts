import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"
import { today, vehicleOf } from "@open-base/core/asset/vehicle/test/vehicle.test-support"

const context = { today }

test("登録の版は理由を省いても書いてもよく、手放した状態で始めない", () => {
  expect(VehicleEntity.change(null, vehicleOf(), context)).toBeInstanceOf(VehicleEntity)
  expect(VehicleEntity.change(null, vehicleOf({ reason: "x" }), context)).toBeInstanceOf(
    VehicleEntity,
  )
  expect(VehicleEntity.change(null, vehicleOf({ status: "disposed" }), context)).toMatchObject({
    constructor: ConflictError,
    code: "vehicle_first_revision_invalid",
  })
})

test("リースとその他は契約の参照を持つ。所有は参照を持たなくてよい", () => {
  expect(() =>
    VehicleEntity.change(null, vehicleOf({ holding_reference: null }), context),
  ).toThrow()
  expect(
    VehicleEntity.change(null, vehicleOf({ holding: "owned", holding_reference: null }), context),
  ).toBeInstanceOf(VehicleEntity)
  expect(() =>
    VehicleEntity.change(null, vehicleOf({ holding_reference: "has space" }), context),
  ).toThrow()
})

test("二つ目からの版も理由を省け、種類は変えず、手放した車両には版を足さない", () => {
  const first = vehicleOf()
  const amended = VehicleEntity.change(first, vehicleOf({ expected_revision: 1 }), context)
  expect(amended).toBeInstanceOf(VehicleEntity)
  expect(amended instanceof VehicleEntity && amended.reason).toBeNull()
  expect(
    VehicleEntity.change(
      first,
      vehicleOf({ expected_revision: 1, kind: "standard_motorcycle", reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "vehicle_kind_fixed" })
  const disposed = vehicleOf({ expected_revision: 1, status: "disposed", reason: "Returned." })
  expect(VehicleEntity.change(first, disposed, context)).toBeInstanceOf(VehicleEntity)
  expect(
    VehicleEntity.change(disposed, vehicleOf({ expected_revision: 2, reason: "Again." }), context),
  ).toMatchObject({ constructor: ConflictError, code: "vehicle_disposed" })
})

test("満了の日が過ぎていても記録でき、版の効く日は今日より後にしない", () => {
  expect(
    VehicleEntity.change(null, vehicleOf({ inspection_expires_on: "2020-01-01" }), context),
  ).toBeInstanceOf(VehicleEntity)
  expect(
    VehicleEntity.change(null, vehicleOf({ effective_on: "2027-04-11" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "vehicle_effective_in_future" })
})
