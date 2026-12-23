import { expect, test } from "vitest"
import { RetentionPeriodValue } from "@open-base/core/governance/resolution/domain/values/retention-period.value"

const keepUntil = (from: string, years: number) =>
  new RetentionPeriodValue({ document: "minutes", place: "head_office", years, from }).keep_until

test("初日を算入せず、最後の年の起算日に応当する日の前日を最後の日にする", () => {
  expect(keepUntil("2027-06-25", 10)).toBe("2037-06-25")
  expect(keepUntil("2027-12-31", 5)).toBe("2032-12-31")
  // 閏日の翌日から起算すると、応当する日の前日は2月の末日になる。
  expect(keepUntil("2028-02-29", 10)).toBe("2038-02-28")
  // 閏日から起算し、最後の年に応当する日が無ければ2月の末日に満了する。
  expect(keepUntil("2028-02-28", 10)).toBe("2038-02-28")
  expect(keepUntil("2028-02-28", 4)).toBe("2032-02-28")
})
