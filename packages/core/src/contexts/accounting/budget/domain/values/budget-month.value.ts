/** 暦の月（`YYYY-MM`）。予算の年度と明細の月に使う。 */
export const BUDGET_MONTH_PATTERN = /^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/

/** 一つの予算の年度に入る月の上限。 */
export const MAX_BUDGET_MONTHS = 12

const pad = (value: number) => String(value).padStart(2, "0")

function partsOf(month: string) {
  const [year, value] = month.split("-").map(Number)
  return { year: year ?? 0, month: value ?? 0 }
}

/** 始まりの月から終わりの月までの月の数。終わりが始まりより前なら0以下になる。 */
export function budgetMonthCount(startsMonth: string, endsMonth: string) {
  const start = partsOf(startsMonth)
  const end = partsOf(endsMonth)
  return (end.year - start.year) * 12 + (end.month - start.month) + 1
}

/** 年度の各月を古い順に返す。1か月から12か月に収まらなければ空。 */
export function budgetMonths(year: Readonly<{ starts_month: string; ends_month: string }>) {
  const count = budgetMonthCount(year.starts_month, year.ends_month)
  if (count < 1 || count > MAX_BUDGET_MONTHS) return []
  const start = partsOf(year.starts_month)
  return Array.from({ length: count }, (_, index) => {
    const offset = start.month - 1 + index
    return `${start.year + Math.floor(offset / 12)}-${pad((offset % 12) + 1)}`
  })
}

/** 月の初日と末日。仕訳の範囲を日付で示すときに使う。 */
export function budgetMonthRange(month: string) {
  const { year, month: value } = partsOf(month)
  const last = new Date(Date.UTC(year, value, 0)).getUTCDate()
  return { starts_on: `${month}-01`, ends_on: `${month}-${pad(last)}` }
}
