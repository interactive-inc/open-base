const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/**
 * `EXPENSE_TAX_PERIOD_START` の課税期間の初日の月日（`04-01` の形）。未設定か形が違えば null にし、課税期間が
 * 要る経費だけを断る。2月29日は年によって無いため受け付けない。
 */
export function parseExpenseTaxPeriodStart(value: string | undefined) {
  const matched = /^(\d{2})-(\d{2})$/.exec(value?.trim() ?? "")
  const month = Number(matched?.[1])
  const day = Number(matched?.[2])
  if (!matched || month < 1 || month > 12 || day < 1 || day > (DAYS_IN_MONTH[month - 1] ?? 0)) {
    return null
  }
  return matched[0]
}
