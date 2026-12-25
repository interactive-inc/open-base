import { expect, test } from "vitest"
import { RevenueScheduleChangeValue } from "@open-base/core/accounting/revenue/domain/values/revenue-schedule-change.value"
import {
  recorded,
  revenueLineOf,
  revenueScheduleOf,
} from "@open-base/core/accounting/revenue/test/revenue-schedule.test-support"

const create = (extra: Parameters<typeof revenueScheduleOf>[0]) =>
  new RevenueScheduleChangeValue(revenueScheduleOf(extra))

test("月の無い計上、0の総額、後の月で減らす額、月の終わりを待たない計上と遅れた計上を受け、月の順に並べる", () => {
  expect(create({ total_minor: 0, lines: [] }).lines).toEqual([])
  expect(
    create({
      lines: [
        revenueLineOf("2028-01", { amount_minor: -300000 }),
        revenueLineOf("2027-12", { ...recorded, recorded_on: "2028-02-29" }),
        revenueLineOf("2027-04", { ...recorded, recorded_on: "2027-04-01" }),
      ],
    }).lines.map((line) => line.month),
  ).toEqual(["2027-04", "2027-12", "2028-01"])
})

test("月の数に上限を付けない", () => {
  const lines = Array.from({ length: 1200 }, (_, index) =>
    revenueLineOf(`${2027 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`, {
      amount_minor: 1,
    }),
  )
  expect(create({ lines }).scheduledTotal).toBe(1200n)
})

test("元の受注は明細の番号まで指し、案件と契約は番号を持たない", () => {
  const id = crypto.randomUUID()
  expect(create({ basis: { type: "order", id, line_number: 3 } }).basis).toEqual({
    type: "order",
    id,
    line_number: 3,
  })
  for (const basis of [
    { type: "order", id },
    { type: "order", id, line_number: 0 },
    { type: "project", id, line_number: 1 },
    { type: "contract", id, line_number: 1 },
  ]) {
    expect(
      () => new RevenueScheduleChangeValue({ ...revenueScheduleOf(), basis } as never),
    ).toThrow()
  }
})

test("重なる月、暦に無い月、計上済みと食い違う日、月の初日より前の計上、負の合計、理由の無い版を断る", () => {
  for (const lines of [
    [revenueLineOf("2027-04"), revenueLineOf("2027-04", recorded)],
    [revenueLineOf("2027-13")],
    [revenueLineOf("2027-4")],
    [revenueLineOf("2027-04-01")],
    [revenueLineOf("2027-04", { status: "recorded" })],
    [revenueLineOf("2027-04", { recorded_on: "2027-04-30" })],
    [revenueLineOf("2027-04", { ...recorded, recorded_on: "2027-03-31" })],
    [revenueLineOf("2027-05", recorded)],
    [revenueLineOf("2027-04", { ...recorded, recorded_on: "2027-04-31" })],
    [revenueLineOf("2027-04", { amount_minor: 0.5 })],
    [revenueLineOf("2027-04"), revenueLineOf("2027-05", { amount_minor: -300001 })],
  ]) {
    expect(() => create({ lines })).toThrow()
  }
  for (const extra of [
    { total_minor: -1 },
    { currency: "jpy" },
    { name: " " },
    { reason: "" },
    { reason: "a".repeat(1001) },
  ]) {
    expect(() => create(extra)).toThrow()
  }
})

test("予定と計上済みの月を合わせて合計し、安全な整数を超えても丸めない", () => {
  const huge = { amount_minor: Number.MAX_SAFE_INTEGER }
  expect(
    create({
      lines: [
        revenueLineOf("2027-04", { ...huge, ...recorded }),
        revenueLineOf("2027-05", huge),
        revenueLineOf("2027-06", { amount_minor: -1 }),
      ],
    }).scheduledTotal,
  ).toBe(18014398509481981n)
})
