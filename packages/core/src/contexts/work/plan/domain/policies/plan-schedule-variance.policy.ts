export type PlanSchedule = Readonly<{ starts_on: string; ends_on: string }>

const DAY = 86_400_000
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

/**
 * 当初の予定（最初の版）と現在の予定の差を日数で返す。正の値は後ろへずれたこと、負の値は前へずれたことを表す。
 */
export function comparePlanSchedule(baseline: PlanSchedule, current: PlanSchedule) {
  return {
    start_variance_days: days(baseline.starts_on, current.starts_on),
    end_variance_days: days(baseline.ends_on, current.ends_on),
  }
}
