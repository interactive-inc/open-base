import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { DrivingLogEntity } from "@open-base/core/safety/driving/domain/entities/driving-log.entity"
import {
  checker,
  logOf,
  now,
  today,
} from "@open-base/core/safety/driving/test/driving.test-support"
import { DrivingLogChangeValue } from "@open-base/core/safety/driving/domain/values/driving-log-change.value"

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function changeDrivingLog(
  previous: DrivingLogChangeValue | null,
  input: DrivingLogChangeValue,
  context: Parameters<typeof DrivingLogEntity.open>[1],
) {
  const command = new DrivingLogChangeValue(input)

  return previous
    ? DrivingLogEntity.from(new DrivingLogChangeValue(previous)).change(command, context)
    : DrivingLogEntity.open(command, context)
}

const context = { today, now }

test("距離は書かれたときだけ持ち、終わりは始まりより後で今より後にしない", () => {
  expect(changeDrivingLog(null, logOf(), context)).toBeInstanceOf(DrivingLogEntity)
  expect(changeDrivingLog(null, logOf({ distance_km: null }), context)).toBeInstanceOf(
    DrivingLogEntity,
  )
  expect(() =>
    changeDrivingLog(null, logOf({ ended_at: "2027-04-10T06:00:00+09:00" }), context),
  ).toThrow()
  expect(
    changeDrivingLog(null, logOf({ ended_at: "2027-04-10T10:00:00+09:00" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "driving_log_in_future" })
})

test("運転者は変えず、訂正は理由を持ち、取り消した記録には版を足さない", () => {
  const first = logOf()
  expect(
    changeDrivingLog(
      first,
      logOf({ expected_revision: 1, driver_employee_id: checker, reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "driving_log_driver_fixed" })
  const voided = logOf({ expected_revision: 1, status: "voided", reason: "Duplicate." })
  expect(changeDrivingLog(first, voided, context)).toBeInstanceOf(DrivingLogEntity)
  expect(
    changeDrivingLog(voided, logOf({ expected_revision: 2, reason: "x" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "driving_log_voided" })
})
