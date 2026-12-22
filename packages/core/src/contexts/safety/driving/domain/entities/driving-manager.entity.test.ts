import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"
import { managerOf, today } from "@open-base/core/safety/driving/test/driving.test-support"

const context = { today }

test("選任の版は理由を持たず、選任の日と届出の日は今日より後にしない", () => {
  expect(DrivingManagerEntity.change(null, managerOf(), context)).toBeInstanceOf(
    DrivingManagerEntity,
  )
  expect(DrivingManagerEntity.change(null, managerOf({ reason: "x" }), context)).toMatchObject({
    constructor: ConflictError,
    code: "driving_manager_first_revision_invalid",
  })
  expect(
    DrivingManagerEntity.change(null, managerOf({ starts_on: "2027-04-11" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_in_future" })
  expect(
    DrivingManagerEntity.change(
      null,
      managerOf({ appointment_notice: { notified_on: "2027-04-11", reference: "r" } }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_in_future" })
})

test("解任は先の日でも記録でき、解任の届出は解任の日を持つ版だけ", () => {
  const first = managerOf()
  expect(
    DrivingManagerEntity.change(
      first,
      managerOf({ expected_revision: 1, ends_on: "2027-06-30", reason: "Rotation." }),
      context,
    ),
  ).toBeInstanceOf(DrivingManagerEntity)
  expect(() =>
    DrivingManagerEntity.change(
      first,
      managerOf({
        expected_revision: 1,
        dismissal_notice: { notified_on: "2027-04-09", reference: "r" },
        reason: "x",
      }),
      context,
    ),
  ).toThrow()
  expect(() =>
    DrivingManagerEntity.change(null, managerOf({ ends_on: "2027-03-31" }), context),
  ).toThrow()
})

test("役割、従業員、使用の本拠は変えず、取り消した選任には版を足さない", () => {
  const first = managerOf()
  expect(
    DrivingManagerEntity.change(first, managerOf({ expected_revision: 1 }), context),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_reason_required" })
  expect(
    DrivingManagerEntity.change(
      first,
      managerOf({ expected_revision: 1, role: "deputy", reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_fixed" })
  expect(
    DrivingManagerEntity.change(
      first,
      managerOf({ expected_revision: 1, home_base: "Other", reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_fixed" })
  const voided = managerOf({ expected_revision: 1, status: "voided", reason: "Wrong person." })
  expect(DrivingManagerEntity.change(first, voided, context)).toBeInstanceOf(DrivingManagerEntity)
  expect(
    DrivingManagerEntity.change(voided, managerOf({ expected_revision: 2, reason: "x" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "driving_manager_voided" })
})
