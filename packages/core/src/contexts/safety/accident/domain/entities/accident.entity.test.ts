import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"
import { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import {
  accidentOf,
  reportOf,
  today,
} from "@open-base/core/safety/accident/test/accident.test-support"

test("災害は従業員を変えず、発生は今日より後にせず、休業の日数は休業にだけ持つ", () => {
  expect(AccidentEntity.change(null, accidentOf(), { today })).toBeInstanceOf(AccidentEntity)
  expect(
    AccidentEntity.change(
      accidentOf(),
      accidentOf({ expected_revision: 1, employee_id: crypto.randomUUID(), reason: "x" }),
      { today },
    ),
  ).toMatchObject({ constructor: ConflictError, code: "accident_employee_fixed" })
  expect(
    AccidentEntity.change(null, accidentOf({ occurred_at: "2027-04-11T09:00:00+09:00" }), {
      today,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "accident_in_future" })
  expect(() =>
    AccidentEntity.change(null, accidentOf({ outcome: "no_absence" }), { today }),
  ).toThrow()
  const voided = accidentOf({ expected_revision: 1, status: "voided", reason: "Duplicate." })
  expect(AccidentEntity.change(accidentOf(), voided, { today })).toBeInstanceOf(AccidentEntity)
  expect(
    AccidentEntity.change(voided, accidentOf({ expected_revision: 2, reason: "x" }), { today }),
  ).toMatchObject({ constructor: ConflictError, code: "accident_voided" })
})

test("報告は取り消していない災害を指し、四半期の報告はその四半期の災害だけを指す", () => {
  const context = { today, accidents: [accidentOf()] }
  expect(AccidentReportEntity.change(null, reportOf(), context)).toBeInstanceOf(
    AccidentReportEntity,
  )
  expect(
    AccidentReportEntity.change(null, reportOf({ quarter: { year: 2027, quarter: 2 } }), context),
  ).toMatchObject({ constructor: ConflictError, code: "accident_report_quarter_mismatch" })
  expect(AccidentReportEntity.change(null, reportOf(), { today, accidents: [] })).toMatchObject({
    constructor: NotFoundError,
    code: "accident_not_found",
  })
  expect(
    AccidentReportEntity.change(null, reportOf(), {
      today,
      accidents: [accidentOf({ status: "voided", reason: "x" })],
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "accident_not_found" })
  expect(
    AccidentReportEntity.change(null, reportOf({ submitted_on: "2027-02-01" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "accident_report_date_invalid" })
  expect(
    AccidentReportEntity.change(null, reportOf({ submitted_on: "2027-04-11" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "accident_report_in_future" })
})

test("報告の区分と指す災害は変えず、遅滞なく出す報告は一件だけを指す", () => {
  const context = { today, accidents: [accidentOf()] }
  expect(
    AccidentReportEntity.change(
      reportOf(),
      reportOf({ expected_revision: 1, kind: "without_delay", quarter: null, reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "accident_report_content_fixed" })
  expect(() =>
    AccidentReportEntity.change(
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
