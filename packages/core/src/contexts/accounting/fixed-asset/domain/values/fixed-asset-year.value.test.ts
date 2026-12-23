import { expect, test } from "vitest"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"

test("事業年度は月の初日に始まり月の末日に終わる1か月から12か月に限る", () => {
  const year = new FixedAssetYearValue({ starts_on: "2027-04-01", ends_on: "2028-03-31" })
  expect([year.first.value, year.last.value, year.months]).toEqual(["2027-04", "2028-03", 12])
  expect(new FixedAssetYearValue({ starts_on: "2027-04-01", ends_on: "2027-09-30" }).months).toBe(6)

  for (const invalid of [
    { starts_on: "2027-04-02", ends_on: "2028-03-31" },
    { starts_on: "2027-04-01", ends_on: "2028-03-30" },
    { starts_on: "2027-04-01", ends_on: "2028-04-30" },
    { starts_on: "2027-04-01", ends_on: "2027-03-31" },
  ]) {
    expect(FixedAssetYearValue.isFiscalYear(invalid)).toBe(false)
    expect(() => new FixedAssetYearValue(invalid)).toThrow("invalid fiscal year")
  }
})

test("次の事業年度は翌日から始まる12か月にする", () => {
  const short = new FixedAssetYearValue({ starts_on: "2027-04-01", ends_on: "2027-09-30" })
  expect(short.following).toEqual(
    new FixedAssetYearValue({ starts_on: "2027-10-01", ends_on: "2028-09-30" }),
  )
})
