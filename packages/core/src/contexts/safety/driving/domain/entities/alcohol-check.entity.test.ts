import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { AlcoholCheckEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-check.entity"
import {
  checkOf,
  checker,
  detectorOf,
  savedDetectorOf,
  now,
  today,
} from "@open-base/core/safety/driving/test/driving.test-support"
import { AlcoholCheckChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-check-change.value"

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function changeAlcoholCheck(
  previous: AlcoholCheckChangeValue | null,
  input: AlcoholCheckChangeValue,
  context: Parameters<typeof AlcoholCheckEntity.open>[1],
) {
  const command = new AlcoholCheckChangeValue(input)

  return previous
    ? AlcoholCheckEntity.from(new AlcoholCheckChangeValue(previous)).change(command, context)
    : AlcoholCheckEntity.open(command, context)
}

const context = { today, now, detector: savedDetectorOf() }

test("検知器の結果は表示のまま残し、酒気を検知しても拒まない", () => {
  expect(changeAlcoholCheck(null, checkOf(), context)).toBeInstanceOf(AlcoholCheckEntity)
  expect(
    changeAlcoholCheck(
      null,
      checkOf({
        detector: { detector_id: detectorOf().id, result: "present" },
        instruction: "Told not to drive.",
      }),
      context,
    ),
  ).toBeInstanceOf(AlcoholCheckEntity)
  expect(() =>
    changeAlcoholCheck(
      null,
      checkOf({ detector: { detector_id: detectorOf().id, result: "unfit" as "present" } }),
      context,
    ),
  ).toThrow()
})

test("検知器を用いなかった事実も残し、用いたときは台帳にある検知器を指す", () => {
  expect(
    changeAlcoholCheck(
      null,
      checkOf({ detector: null, observation: { method: "voice", note: "Detector was missing." } }),
      { today, now, detector: null },
    ),
  ).toBeInstanceOf(AlcoholCheckEntity)
  expect(changeAlcoholCheck(null, checkOf(), { today, now, detector: null })).toMatchObject({
    constructor: NotFoundError,
    code: "alcohol_detector_not_found",
  })
})

test("確認した人が運転者と同じでも記録する", () => {
  expect(
    changeAlcoholCheck(null, checkOf({ driver_employee_id: checker }), context),
  ).toBeInstanceOf(AlcoholCheckEntity)
})

test("確認の日時は今より後にせず、記録した日は今日", () => {
  expect(
    changeAlcoholCheck(null, checkOf({ checked_at: "2027-04-10T09:00:01+09:00" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "alcohol_check_in_future" })
  expect(changeAlcoholCheck(null, checkOf({ recorded_on: "2027-04-09" }), context)).toMatchObject({
    constructor: ConflictError,
    code: "alcohol_check_date_invalid",
  })
})

test("段階と運転者は変えず、訂正は理由を持ち、取り消した記録には版を足さない", () => {
  const first = checkOf()
  expect(changeAlcoholCheck(first, checkOf({ expected_revision: 1 }), context)).toMatchObject({
    constructor: ConflictError,
    code: "alcohol_check_reason_required",
  })
  expect(
    changeAlcoholCheck(
      first,
      checkOf({ expected_revision: 1, phase: "after", reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "alcohol_check_fixed" })
  const voided = checkOf({ expected_revision: 1, status: "voided", reason: "Duplicate." })
  expect(changeAlcoholCheck(first, voided, context)).toBeInstanceOf(AlcoholCheckEntity)
  expect(
    changeAlcoholCheck(voided, checkOf({ expected_revision: 2, reason: "x" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "alcohol_check_voided" })
})

test("運転者と確認者の移行IDはそのまま扱い、車両のUUIDや空白の検査は緩めない", () => {
  const values = checkOf({ driver_employee_id: "Emp/1:社員", checker_employee_id: "Emp/2:社員" })
  expect(new AlcoholCheckChangeValue(values)).toMatchObject({
    driver_employee_id: "Emp/1:社員",
    checker_employee_id: "Emp/2:社員",
  })
  for (const driver_employee_id of ["", "Emp 1", "E".repeat(129)]) {
    expect(() => new AlcoholCheckChangeValue({ ...values, driver_employee_id })).toThrow()
  }
  expect(() => new AlcoholCheckChangeValue({ ...values, vehicle_id: "Emp/1:社員" })).toThrow()
})
