/** 締める単位。暦の月か、月の初日に始まり月の末日に終わる1か月から12か月の事業年度。 */
type JournalPeriod =
  | Readonly<{ type: "month"; month: string }>
  | Readonly<{ type: "year"; starts_on: string; ends_on: string }>

export type JournalPeriodRange = Readonly<{
  period_key: string
  starts_on: string
  ends_on: string
  month_count: number
}>

const pad = (value: number) => String(value).padStart(2, "0")

function monthOf(date: string) {
  const parts = date.split("-").map(Number)
  const year = parts[0]
  const month = parts[1]
  return { year: year ?? 0, month: month ?? 0 }
}

function lastDayOf(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function monthRange(year: number, month: number) {
  return {
    starts_on: `${year}-${pad(month)}-01`,
    ends_on: `${year}-${pad(month)}-${pad(lastDayOf(year, month))}`,
  }
}

/** 期間の識別と範囲。月の初日と末日に揃わない年度、12か月を超える年度はnull。 */
function range(period: JournalPeriod): JournalPeriodRange | null {
  if (period.type === "month") {
    const source = monthOf(`${period.month}-01`)
    const year = source.year
    const month = source.month
    return {
      period_key: `month:${period.month}`,
      ...monthRange(year, month),
      month_count: 1,
    }
  }
  const start = monthOf(period.starts_on)
  const end = monthOf(period.ends_on)
  const count = (end.year - start.year) * 12 + (end.month - start.month) + 1
  const aligned =
    period.starts_on === monthRange(start.year, start.month).starts_on &&
    period.ends_on === monthRange(end.year, end.month).ends_on
  if (!aligned || count < 1 || count > 12) {
    return null
  }
  return {
    period_key: `year:${period.starts_on}..${period.ends_on}`,
    starts_on: period.starts_on,
    ends_on: period.ends_on,
    month_count: count,
  }
}
export const journalPeriodRules = Object.freeze({ range })
