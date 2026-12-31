import { RevenueAllocationValue } from "@open-base/core/accounting/revenue/domain/values/revenue-allocation.value"
import { expect, test } from "vitest"

const part = { line: { quantity: 3, amountMinor: 101 }, quantity: 1, stepMinor: 10, others: [] }

test("全量を一度で計上するときは端数を落とさない", () => {
  expect(new RevenueAllocationValue({ ...part, quantity: 3 }).amountMinor).toBe(101)
})

test("数量の不足と未計上を区別し、最後の計上だけが端数を受け取る", () => {
  const posted = { quantity: 1, isPosted: true }
  expect(new RevenueAllocationValue({ ...part, others: [posted] }).amountMinor).toBe(30)
  expect(
    new RevenueAllocationValue({ ...part, others: [posted, { ...posted, isPosted: false }] })
      .amountMinor,
  ).toBe(30)
  expect(new RevenueAllocationValue({ ...part, others: [posted, posted] }).amountMinor).toBe(41)
  expect(
    new RevenueAllocationValue({ ...part, stepMinor: 1, others: [posted, posted] }).amountMinor,
  ).toBe(35)
})

test("どの案件から計上しても最後に明細の金額にそろう", () => {
  for (const stepMinor of [1, 5, 10, 100]) {
    for (const quantities of [
      [1, 2, 4],
      [4, 2, 1],
      [2, 1, 4],
    ]) {
      const projects = quantities.map((quantity) => ({ quantity, isPosted: false }))
      let sum = 0
      for (const project of projects) {
        sum += new RevenueAllocationValue({
          line: { quantity: 7, amountMinor: 5003 },
          stepMinor,
          quantity: project.quantity,
          others: projects.filter((other) => other !== project),
        }).amountMinor
        project.isPosted = true
      }
      expect(sum).toBe(5003)
    }
  }
})

test("金額を切り捨てる単位は正の整数に限る", () => {
  for (const stepMinor of [0, -1, 0.1, Infinity]) {
    expect(() => new RevenueAllocationValue({ ...part, stepMinor })).toThrow(RangeError)
  }
})
