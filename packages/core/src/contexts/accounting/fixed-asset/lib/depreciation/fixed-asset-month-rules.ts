/**
 * 事業年度。仕訳と帳簿の年度の締めと同じく、月の初日に始まり月の末日に終わる1か月から12か月。
 * `starts_on` と `ends_on` は日付。
 */
export type FiscalYear = Readonly<{ starts_on: string; ends_on: string }>

export type FiscalYearRange = Readonly<{ first: string; last: string; months: number }>

/** 暦の月（`YYYY-MM`）。償却を記録する月と、年度の始まりと終わりの月に使う。 */
const FIXED_ASSET_MONTH_PATTERN = /^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/

/** 一つの事業年度に入る月の上限。仕訳と帳簿の年度と同じく1か月から12か月。 */
const MAX_FISCAL_YEAR_MONTHS = 12

const pad = (value: number) => String(value).padStart(2, "0")

/** 月の通し番号。月の差を数えるときに使う。 */
function monthIndex(month: string) {
  const parts = month.split("-").map(Number)
  const year = parts[0]
  const value = parts[1]
  return (year ?? 0) * 12 + (value ?? 1) - 1
}

function monthFromIndex(index: number) {
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`
}

/** 日付の月。 */
const monthOf = (date: string) => date.slice(0, 7)

/** 次の月。 */
const nextMonth = (month: string) => monthFromIndex(monthIndex(month) + 1)

/** 始まりの月から終わりの月までの月の数。両端を含み、終わりが前なら0以下。 */
const monthsBetween = (from: string, to: string) => monthIndex(to) - monthIndex(from) + 1

/** 月の末日。 */
function lastDayOf(month: string) {
  const parts = month.split("-").map(Number)
  const year = parts[0]
  const value = parts[1]
  const last = new Date(Date.UTC(year ?? 0, value ?? 1, 0)).getUTCDate()
  return `${month}-${pad(last)}`
}

/** 翌日。 */
function nextDay(date: string) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)
}

/** 年度の最初と最後の月と月の数。月の初日と末日に揃わない年度、12か月を超える年度は null。 */
function fiscalYearRange(year: FiscalYear): FiscalYearRange | null {
  const first = monthOf(year.starts_on)
  const last = monthOf(year.ends_on)
  const months = monthsBetween(first, last)
  if (
    !FIXED_ASSET_MONTH_PATTERN.test(first) ||
    !FIXED_ASSET_MONTH_PATTERN.test(last) ||
    year.starts_on !== `${first}-01` ||
    year.ends_on !== lastDayOf(last) ||
    months < 1 ||
    months > MAX_FISCAL_YEAR_MONTHS
  )
    return null
  return { first, last, months }
}

/** 年度に日付が入るか。 */
const inFiscalYear = (year: FiscalYear, date: string) =>
  year.starts_on <= date && date <= year.ends_on
export const fixedAssetMonthRules = Object.freeze({
  FIXED_ASSET_MONTH_PATTERN,
  MAX_FISCAL_YEAR_MONTHS,
  monthIndex,
  monthFromIndex,
  monthOf,
  nextMonth,
  monthsBetween,
  lastDayOf,
  nextDay,
  fiscalYearRange,
  inFiscalYear,
})
