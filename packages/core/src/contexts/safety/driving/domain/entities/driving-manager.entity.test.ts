import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"
import {
  managerOf,
  savedManagerOf,
  today,
} from "@open-base/core/safety/driving/test/driving.test-support"
import { DrivingManagerChangeValue } from "@open-base/core/safety/driving/domain/values/driving-manager-change.value"

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function changeDrivingManager(
  previous: DrivingManagerChangeValue | null,
  input: DrivingManagerChangeValue,
  context: Parameters<typeof DrivingManagerEntity.open>[1],
) {
  const command = new DrivingManagerChangeValue(input)

  return previous
    ? DrivingManagerEntity.from(new DrivingManagerChangeValue(previous)).change(command, context)
    : DrivingManagerEntity.open(command, context)
}

const context = { today }

test("選任の版は理由を持たず、選任の日と届出の日は今日より後にしない", () => {
  expect(changeDrivingManager(null, managerOf(), context)).toBeInstanceOf(DrivingManagerEntity)
  expect(changeDrivingManager(null, managerOf({ reason: "x" }), context)).toMatchObject({
    constructor: ConflictError,
    code: "driving_manager_first_revision_invalid",
  })
  expect(changeDrivingManager(null, managerOf({ starts_on: "2027-04-11" }), context)).toMatchObject(
    { constructor: ConflictError, code: "driving_manager_in_future" },
  )
  expect(
    changeDrivingManager(
      null,
      managerOf({ appointment_notice: { notified_on: "2027-04-11", reference: "r" } }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_in_future" })
})

test("解任は先の日でも記録でき、解任の届出は解任の日を持つ版だけ", () => {
  const first = managerOf()
  expect(
    changeDrivingManager(
      first,
      managerOf({ expected_revision: 1, ends_on: "2027-06-30", reason: "Rotation." }),
      context,
    ),
  ).toBeInstanceOf(DrivingManagerEntity)
  expect(() =>
    changeDrivingManager(
      first,
      managerOf({
        expected_revision: 1,
        dismissal_notice: { notified_on: "2027-04-09", reference: "r" },
        reason: "x",
      }),
      context,
    ),
  ).toThrow()
  expect(() => changeDrivingManager(null, managerOf({ ends_on: "2027-03-31" }), context)).toThrow()
})

test("役割、従業員、使用の本拠は変えず、取り消した選任には版を足さない", () => {
  const first = managerOf()
  expect(changeDrivingManager(first, managerOf({ expected_revision: 1 }), context)).toMatchObject({
    constructor: ConflictError,
    code: "driving_manager_reason_required",
  })
  expect(
    changeDrivingManager(
      first,
      managerOf({ expected_revision: 1, role: "deputy", reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_fixed" })
  expect(
    changeDrivingManager(
      first,
      managerOf({ expected_revision: 1, home_base: "Other", reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_fixed" })
  const voided = managerOf({ expected_revision: 1, status: "voided", reason: "Wrong person." })
  expect(changeDrivingManager(first, voided, context)).toBeInstanceOf(DrivingManagerEntity)
  expect(
    changeDrivingManager(voided, managerOf({ expected_revision: 2, reason: "x" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_voided" })
})

test("選任の台数は規則の版として持ち、届出の期限の目安は15日後", () => {
  expect(savedManagerOf({ starts_on: "2027-04-10" }).rule).toMatchObject({
    large_passenger_capacity: 11,
    large_passenger_threshold: 1,
    other_threshold: 5,
    motorcycle_weight: 0.5,
    deputy_threshold: 20,
  })
  const manager = savedManagerOf({ starts_on: "2027-04-20", ends_on: "2027-04-30" })
  expect(manager.appointmentNoticeDueOn).toBe("2027-05-05")
  expect(manager.dismissalNoticeDueOn).toBe("2027-05-15")
  expect(savedManagerOf().dismissalNoticeDueOn).toBeNull()
})
