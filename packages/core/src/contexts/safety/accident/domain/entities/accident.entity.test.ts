import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"
import { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import {
  accidentOf,
  savedAccidentOf,
  reportOf,
  today,
} from "@open-base/core/safety/accident/test/accident.test-support"
import { AccidentChangeValue } from "@open-base/core/safety/accident/domain/values/accident-change.value"
import { AccidentReportChangeValue } from "@open-base/core/safety/accident/domain/values/accident-report-change.value"

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function changeAccident(
  previous: AccidentChangeValue | null,
  input: AccidentChangeValue,
  context: Parameters<typeof AccidentEntity.open>[1],
) {
  const command = new AccidentChangeValue(input)

  return previous
    ? AccidentEntity.from(new AccidentChangeValue(previous)).change(command, context)
    : AccidentEntity.open(command, context)
}

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function changeAccidentReport(
  previous: AccidentReportChangeValue | null,
  input: AccidentReportChangeValue,
  context: Parameters<typeof AccidentReportEntity.open>[1],
) {
  const command = new AccidentReportChangeValue(input)

  return previous
    ? AccidentReportEntity.from(new AccidentReportChangeValue(previous)).change(command, context)
    : AccidentReportEntity.open(command, context)
}

test("災害は従業員を変えず、発生は今日より後にせず、休業の日数は休業にだけ持つ", () => {
  expect(changeAccident(null, accidentOf(), { today })).toBeInstanceOf(AccidentEntity)
  expect(
    changeAccident(
      accidentOf(),
      accidentOf({ expected_revision: 1, employee_id: crypto.randomUUID(), reason: "x" }),
      { today },
    ),
  ).toMatchObject({ constructor: ConflictError, code: "accident_employee_fixed" })
  expect(
    changeAccident(null, accidentOf({ occurred_at: "2027-04-11T09:00:00+09:00" }), {
      today,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "accident_in_future" })
  expect(() => changeAccident(null, accidentOf({ outcome: "no_absence" }), { today })).toThrow()
  const voided = accidentOf({ expected_revision: 1, status: "voided", reason: "Duplicate." })
  expect(changeAccident(accidentOf(), voided, { today })).toBeInstanceOf(AccidentEntity)
  expect(
    changeAccident(voided, accidentOf({ expected_revision: 2, reason: "x" }), { today }),
  ).toMatchObject({ constructor: ConflictError, code: "accident_voided" })
})

test("報告は取り消していない災害を指し、四半期の報告はその四半期の災害だけを指す", () => {
  const context = { today, accidents: [savedAccidentOf()] }
  expect(changeAccidentReport(null, reportOf(), context)).toBeInstanceOf(AccidentReportEntity)
  expect(
    changeAccidentReport(null, reportOf({ quarter: { year: 2027, quarter: 2 } }), context),
  ).toMatchObject({ constructor: ConflictError, code: "accident_report_quarter_mismatch" })
  expect(changeAccidentReport(null, reportOf(), { today, accidents: [] })).toMatchObject({
    constructor: NotFoundError,
    code: "accident_not_found",
  })
  expect(
    changeAccidentReport(null, reportOf(), {
      today,
      accidents: [savedAccidentOf({ status: "voided", reason: "x" })],
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "accident_not_found" })
  expect(
    changeAccidentReport(null, reportOf({ submitted_on: "2027-02-01" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "accident_report_date_invalid" })
  expect(
    changeAccidentReport(null, reportOf({ submitted_on: "2027-04-11" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "accident_report_in_future" })
})

test("報告の区分と指す災害は変えず、遅滞なく出す報告は一件だけを指す", () => {
  const context = { today, accidents: [savedAccidentOf()] }
  expect(
    changeAccidentReport(
      reportOf(),
      reportOf({ expected_revision: 1, kind: "without_delay", quarter: null, reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "accident_report_content_fixed" })
  expect(() =>
    changeAccidentReport(
      null,
      reportOf({
        kind: "without_delay",
        quarter: null,
        accident_ids: [crypto.randomUUID(), crypto.randomUUID()],
      }),
      context,
    ),
  ).toThrow()
})

test("死亡と4日以上の休業は遅滞なく、4日に満たない休業は四半期の翌月末日を示す", () => {
  expect(savedAccidentOf({ outcome: "death", absence_days: null }).reportDue).toEqual({
    kind: "without_delay",
  })
  expect(savedAccidentOf({ absence_days: 4 }).reportDue).toEqual({
    kind: "without_delay",
  })
  expect(savedAccidentOf().reportDue).toEqual({
    kind: "quarterly",
    year: 2027,
    quarter: 1,
    due_on: "2027-04-30",
  })
  expect(savedAccidentOf({ occurred_at: "2027-12-31T23:00:00+09:00" }).reportDue).toEqual({
    kind: "quarterly",
    year: 2027,
    quarter: 4,
    due_on: "2028-01-31",
  })
})

test("休業の無い災害は対象にならず、日数が決まらなければ示さない", () => {
  expect(savedAccidentOf({ outcome: "no_absence", absence_days: null }).reportDue).toEqual({
    kind: "not_applicable",
  })
  expect(savedAccidentOf({ absence_days: null }).reportDue).toEqual({
    kind: "undetermined",
  })
})
