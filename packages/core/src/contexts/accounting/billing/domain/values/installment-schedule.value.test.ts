import { InstallmentScheduleValue } from "@open-base/core/accounting/billing/domain/values/installment-schedule.value"
import { expect, test } from "vitest"

const terms = {
  totalMinor: 100,
  count: 3,
  intervalMonths: 1,
  firstBillingOn: "2028-01-31",
  firstDueOn: null,
}

test("短い月を挟んでも起算日は動かさず、最後の回に残額を入れる", () => {
  expect(new InstallmentScheduleValue(terms).installments).toEqual([
    { number: 1, billingOn: "2028-01-31", dueOn: "2028-02-29", amountMinor: 33 },
    { number: 2, billingOn: "2028-02-29", dueOn: "2028-03-31", amountMinor: 33 },
    { number: 3, billingOn: "2028-03-31", dueOn: "2028-04-30", amountMinor: 34 },
  ])
})

test("期日を指定すれば請求日とは別に月を数える", () => {
  expect(
    new InstallmentScheduleValue({
      ...terms,
      totalMinor: 1,
      firstBillingOn: "2027-11-15",
      firstDueOn: "2027-12-31",
      intervalMonths: 2,
    }).installments,
  ).toEqual([
    { number: 1, billingOn: "2027-11-15", dueOn: "2027-12-31", amountMinor: 0 },
    { number: 2, billingOn: "2028-01-15", dueOn: "2028-02-29", amountMinor: 0 },
    { number: 3, billingOn: "2028-03-15", dueOn: "2028-04-30", amountMinor: 1 },
  ])
})

test("単発と最終年の期日、割り切れない金額の合計を保つ", () => {
  const last = "9999-12-31"
  expect(
    new InstallmentScheduleValue({
      ...terms,
      count: 1,
      intervalMonths: null,
      firstBillingOn: last,
      firstDueOn: last,
    }).installments,
  ).toEqual([{ number: 1, billingOn: last, dueOn: last, amountMinor: 100 }])
  for (const totalMinor of [0, 1, 1234567, Number.MAX_SAFE_INTEGER]) {
    for (const count of [2, 3, 9, 36]) {
      const lines = new InstallmentScheduleValue({ ...terms, totalMinor, count }).installments
      expect(lines).toHaveLength(count)
      expect(lines?.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(totalMinor)
    }
  }
})

test("期日の逆転、不正な暦日・回数・間隔・金額、年の範囲外は予定にしない", () => {
  for (const change of [
    { firstDueOn: "2028-01-30" },
    { firstDueOn: "2029-02-29" },
    { firstBillingOn: "2027-02-29" },
    { count: 0 },
    { count: 1 },
    { count: 2.5 },
    { intervalMonths: null },
    { intervalMonths: 0 },
    { intervalMonths: 1.5 },
    { count: Number.MAX_SAFE_INTEGER },
    { totalMinor: -1 },
    { totalMinor: 0.01 },
    { totalMinor: Number.MAX_SAFE_INTEGER + 1 },
    { firstBillingOn: "9999-10-01" },
    { firstDueOn: "9999-11-30" },
  ]) {
    expect(new InstallmentScheduleValue({ ...terms, ...change }).installments).toBeNull()
  }
})
