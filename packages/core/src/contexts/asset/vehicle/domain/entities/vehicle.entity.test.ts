import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"
import { VehicleChangeValue } from "@open-base/core/asset/vehicle/domain/values/vehicle-change.value"
import { today, vehicleOf } from "@open-base/core/asset/vehicle/test/vehicle.test-support"

const context = { today }

const open = (fields: ReturnType<typeof vehicleOf>) =>
  VehicleEntity.open(new VehicleChangeValue(fields), context)

const change = (previous: ReturnType<typeof vehicleOf>, fields: ReturnType<typeof vehicleOf>) =>
  new VehicleEntity({ version: new VehicleChangeValue(previous) }).change(
    new VehicleChangeValue(fields),
    context,
  )

test("登録の版は理由を省いても書いてもよく、手放した状態で始めない", () => {
  expect(open(vehicleOf())).toBeInstanceOf(VehicleEntity)
  expect(open(vehicleOf({ reason: "x" }))).toBeInstanceOf(VehicleEntity)
  expect(open(vehicleOf({ status: "disposed" }))).toMatchObject({
    constructor: ConflictError,
    code: "vehicle_first_revision_invalid",
  })
})

test("リースとその他は契約の参照を持つ。所有は参照を持たなくてよい", () => {
  expect(() => open(vehicleOf({ holding_reference: null }))).toThrow()
  expect(open(vehicleOf({ holding: "owned", holding_reference: null }))).toBeInstanceOf(
    VehicleEntity,
  )
  expect(() => open(vehicleOf({ holding_reference: "has space" }))).toThrow()
})

test("二つ目からの版も理由を省け、種類は変えず、手放した車両には版を足さない", () => {
  const first = vehicleOf()
  const amended = change(first, vehicleOf({ expected_revision: 1 }))
  expect(amended).toBeInstanceOf(VehicleEntity)
  expect(amended instanceof VehicleEntity && amended.version.reason).toBeNull()
  expect(
    change(first, vehicleOf({ expected_revision: 1, kind: "standard_motorcycle", reason: "x" })),
  ).toMatchObject({ constructor: ConflictError, code: "vehicle_kind_fixed" })
  const disposed = vehicleOf({ expected_revision: 1, status: "disposed", reason: "Returned." })
  expect(change(first, disposed)).toBeInstanceOf(VehicleEntity)
  expect(change(disposed, vehicleOf({ expected_revision: 2, reason: "Again." }))).toMatchObject({
    constructor: ConflictError,
    code: "vehicle_disposed",
  })
})

test("満了の日が過ぎていても記録でき、版の効く日は今日より後にしない", () => {
  expect(open(vehicleOf({ inspection_expires_on: "2020-01-01" }))).toBeInstanceOf(VehicleEntity)
  expect(open(vehicleOf({ effective_on: "2027-04-11" }))).toMatchObject({
    constructor: ConflictError,
    code: "vehicle_effective_in_future",
  })
})
