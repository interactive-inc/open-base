/** 暦日を日数だけずらす。日付は `YYYY-MM-DD` の UTC の暦日として扱う。 */
function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}
export const contractDateRules = Object.freeze({ shiftDate })
