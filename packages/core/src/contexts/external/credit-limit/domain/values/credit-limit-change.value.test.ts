import { expect, test } from "vitest"
import { CreditLimitChangeValue } from "@open-base/core/external/credit-limit/domain/values/credit-limit-change.value"
import { creditLimitOf } from "@open-base/core/external/credit-limit/test/credit-limit.test-support"

const create = (extra: Parameters<typeof creditLimitOf>[0]) =>
  new CreditLimitChangeValue(creditLimitOf(extra))

test("0の額と、見直す日の無い決定と、長い根拠を受ける", () => {
  expect(create({ limit_minor: 0, review_on: null, basis: "a".repeat(20000) }).terms).toMatchObject(
    { limit_minor: 0, review_on: null },
  )
  expect(create({ review_on: "2027-04-01" }).review_on).toBe("2027-04-01")
})

test("食い違う日付と番号、通貨でない文字、負と端数の額、理由の無い版を断る", () => {
  for (const extra of [
    { review_on: "2027-03-31" },
    { application_number: 7 },
    { status: "withdrawn" as const, application_number: 7 },
    { currency: "jpy" },
    { limit_minor: -1 },
    { limit_minor: 0.5 },
    { effective_on: "2027-02-30" },
    { basis: " " },
    { reason: "" },
  ]) {
    expect(() => create(extra)).toThrow()
  }
})
