import { expect, test } from "vitest"
import { AccidentReportDue } from "@open-base/core/safety/accident/lib/reporting/accident-report-due"
import { accidentOf } from "@open-base/core/safety/accident/test/accident.test-support"

test("死亡と4日以上の休業は遅滞なく、4日に満たない休業は四半期の翌月末日を示す", () => {
  expect(
    AccidentReportDue.accidentReportDueOf(accidentOf({ outcome: "death", absence_days: null })),
  ).toEqual({
    kind: "without_delay",
  })
  expect(AccidentReportDue.accidentReportDueOf(accidentOf({ absence_days: 4 }))).toEqual({
    kind: "without_delay",
  })
  expect(AccidentReportDue.accidentReportDueOf(accidentOf())).toEqual({
    kind: "quarterly",
    year: 2027,
    quarter: 1,
    due_on: "2027-04-30",
  })
  expect(
    AccidentReportDue.accidentReportDueOf(accidentOf({ occurred_at: "2027-12-31T23:00:00+09:00" })),
  ).toEqual({
    kind: "quarterly",
    year: 2027,
    quarter: 4,
    due_on: "2028-01-31",
  })
})

test("休業の無い災害は対象にならず、日数が決まらなければ示さない", () => {
  expect(
    AccidentReportDue.accidentReportDueOf(
      accidentOf({ outcome: "no_absence", absence_days: null }),
    ),
  ).toEqual({
    kind: "not_applicable",
  })
  expect(AccidentReportDue.accidentReportDueOf(accidentOf({ absence_days: null }))).toEqual({
    kind: "undetermined",
  })
})
