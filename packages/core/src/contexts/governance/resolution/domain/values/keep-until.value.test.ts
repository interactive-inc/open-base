import { expect, test } from "vitest"
import { keepUntilRules } from "@open-base/core/governance/resolution/lib/keep-until-rules"

test("初日を算入せず、最後の年の起算日に応当する日の前日を最後の日にする", () => {
  expect(keepUntilRules.keepUntil("2027-06-25", 10)).toBe("2037-06-25")
  expect(keepUntilRules.keepUntil("2027-12-31", 5)).toBe("2032-12-31")
  // 閏日の翌日から起算すると、応当する日の前日は2月の末日になる。
  expect(keepUntilRules.keepUntil("2028-02-29", 10)).toBe("2038-02-28")
  // 閏日から起算し、最後の年に応当する日が無ければ2月の末日に満了する。
  expect(keepUntilRules.keepUntil("2028-02-28", 10)).toBe("2038-02-28")
  expect(keepUntilRules.keepUntil("2028-02-28", 4)).toBe("2032-02-28")
})

test("株主総会は本店に10年と支店の写しに5年、取締役会は本店に10年、決議の省略の書面は10年を示す", () => {
  expect(keepUntilRules.meetingRetention("shareholders", "2027-06-25")).toEqual([
    { document: "minutes", place: "head_office", years: 10, keep_until: "2037-06-25" },
    { document: "minutes_copy", place: "branch", years: 5, keep_until: "2032-06-25" },
  ])
  expect(keepUntilRules.meetingRetention("board", "2027-06-25")).toEqual([
    { document: "minutes", place: "head_office", years: 10, keep_until: "2037-06-25" },
  ])
  expect(keepUntilRules.writtenRetention("2027-07-01")).toEqual([
    { document: "written_consents", place: "head_office", years: 10, keep_until: "2037-07-01" },
  ])
})

test("監査役会の議事録は会日から10年本店に備え置く", () => {
  expect(keepUntilRules.meetingRetention("audit_board", "2027-06-25")).toEqual([
    { document: "minutes", place: "head_office", years: 10, keep_until: "2037-06-25" },
  ])
})
