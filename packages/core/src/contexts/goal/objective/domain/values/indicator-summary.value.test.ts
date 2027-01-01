import { expect, test } from "vitest"
import { IndicatorSummaryValue } from "@open-base/core/goal/objective/domain/values/indicator-summary.value"

test("桁落ちのない合算と平均、丸める前の達成率", () => {
  expect(
    new IndicatorSummaryValue({
      scale: 6,
      target: "0.000002",
      values: ["999999999999999.000002", "-999999999999999.000001"],
    }),
  ).toEqual({
    count: 2,
    sum: "0.000001",
    average: "0.000001",
    sum_to_target_percent: "50.00",
    average_to_target_percent: "25.00",
  })
  expect(new IndicatorSummaryValue({ scale: 0, target: "0", values: ["-1", "-2"] })).toMatchObject({
    sum: "-3",
    average: "-2",
    sum_to_target_percent: null,
    average_to_target_percent: null,
  })
  expect(new IndicatorSummaryValue({ scale: 1, target: "-3.0", values: ["1.0"] })).toMatchObject({
    sum_to_target_percent: "-33.33",
  })
})
