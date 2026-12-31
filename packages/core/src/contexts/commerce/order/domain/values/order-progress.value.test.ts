import { OrderProgressValue } from "@open-base/core/commerce/order/domain/values/order-progress.value"
import { expect, test } from "vitest"

const period = {
  currency: "JPY",
  taxBasis: "exclusive",
  orderedMinor: 1000,
  recognizedMinor: 700,
  invoicedMinor: 600,
  receivedMinor: 580,
} as const

test("受注残は売上計上時、未収は入金時に減る", () => {
  const balances = new OrderProgressValue(period)
  expect(balances).toMatchObject({ ...period, backlogMinor: 300, uncollectedMinor: 20 })
  expect(Object.isFrozen(balances)).toBe(true)
})

test("未取得の累計は関係する残額だけを不明にする", () => {
  for (const missing of ["orderedMinor", "recognizedMinor"]) {
    expect(new OrderProgressValue({ ...period, [missing]: null })).toMatchObject({
      backlogMinor: null,
      uncollectedMinor: 20,
    })
  }
  for (const missing of ["invoicedMinor", "receivedMinor"]) {
    expect(new OrderProgressValue({ ...period, [missing]: null })).toMatchObject({
      backlogMinor: 300,
      uncollectedMinor: null,
    })
  }
  expect(new OrderProgressValue({ ...period, receivedMinor: 0 })).toMatchObject({
    uncollectedMinor: 600,
  })
})

test("取り消しや過入金の符号を失わない", () => {
  expect(new OrderProgressValue({ ...period, orderedMinor: 0, receivedMinor: 625 })).toMatchObject({
    backlogMinor: -700,
    uncollectedMinor: -25,
  })
  expect(
    new OrderProgressValue({ ...period, invoicedMinor: -100, receivedMinor: -100 }),
  ).toMatchObject({ uncollectedMinor: 0 })
})

test("基準の欠落、小数、差額と入力の桁あふれを断る", () => {
  expect(() => new OrderProgressValue({ ...period, currency: "" })).toThrow(RangeError)
  for (const amount of [Infinity, NaN, 0.1, Number.MAX_SAFE_INTEGER + 1]) {
    expect(
      () => new OrderProgressValue({ ...period, orderedMinor: amount, recognizedMinor: null }),
    ).toThrow("Amount outside integer range")
  }
  expect(
    () =>
      new OrderProgressValue({
        ...period,
        invoicedMinor: Number.MAX_SAFE_INTEGER,
        receivedMinor: -1,
      }),
  ).toThrow("Amount outside integer range")
})
