import { expect, test } from "vitest"
import { SuppressWhistleblowingSummaryService } from "@open-base/core/whistleblowing/whistleblowing/domain/services/suppress-whistleblowing-summary.service"

const suppressWhistleblowingSummaryService = new SuppressWhistleblowingSummaryService()

test("下限より少ない件数は0も含めて伏せ、受け付けた件数を伏せれば内訳も伏せる", () => {
  expect(
    suppressWhistleblowingSummaryService.suppressWhistleblowingSummary(
      { received: 12, inProgress: 6, closed: 6, corrected: 5 },
      5,
    ),
  ).toEqual({ received: 12, in_progress: 6, closed: 6, corrected: 5, suppressed: false })
  expect(
    suppressWhistleblowingSummaryService.suppressWhistleblowingSummary(
      { received: 4, inProgress: 0, closed: 4, corrected: 0 },
      5,
    ),
  ).toEqual({ received: null, in_progress: null, closed: null, corrected: null, suppressed: true })
  expect(
    suppressWhistleblowingSummaryService.suppressWhistleblowingSummary(
      { received: 0, inProgress: 0, closed: 0, corrected: 0 },
      5,
    ).received,
  ).toBeNull()
})

test("対応中か終了の一方だけを伏せると差から求まるので、両方を伏せる", () => {
  expect(
    suppressWhistleblowingSummaryService.suppressWhistleblowingSummary(
      { received: 9, inProgress: 2, closed: 7, corrected: 6 },
      5,
    ),
  ).toEqual({ received: 9, in_progress: null, closed: null, corrected: 6, suppressed: true })
  expect(
    suppressWhistleblowingSummaryService.suppressWhistleblowingSummary(
      { received: 9, inProgress: 7, closed: 2, corrected: 1 },
      5,
    ),
  ).toEqual({ received: 9, in_progress: null, closed: null, corrected: null, suppressed: true })
})

test("下限の設定は未設定なら既定で、整数でないか2より小さければ断る", () => {
  expect(suppressWhistleblowingSummaryService.parseWhistleblowingSummaryMinimum(undefined)).toBe(
    SuppressWhistleblowingSummaryService.WHISTLEBLOWING_SUMMARY_DEFAULT_MINIMUM,
  )
  expect(suppressWhistleblowingSummaryService.parseWhistleblowingSummaryMinimum("10")).toBe(10)
  for (const value of ["1", "0", "-3", "2.5", "five", "1001"]) {
    expect(
      suppressWhistleblowingSummaryService.parseWhistleblowingSummaryMinimum(value),
    ).toBeInstanceOf(Error)
  }
})

test("年度は始まりの月から12か月で、うるう年の末日も求める", () => {
  expect(suppressWhistleblowingSummaryService.whistleblowingSummaryPeriod(2027, 4)).toEqual({
    year: 2027,
    from: "2027-04-01",
    to: "2028-03-31",
  })
  expect(suppressWhistleblowingSummaryService.whistleblowingSummaryPeriod(2027, 3)).toEqual({
    year: 2027,
    from: "2027-03-01",
    to: "2028-02-29",
  })
  expect(suppressWhistleblowingSummaryService.whistleblowingSummaryPeriod(2027, 1).to).toBe(
    "2027-12-31",
  )
})
