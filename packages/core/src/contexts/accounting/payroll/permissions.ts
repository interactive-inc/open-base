export const PAYROLL_PERMISSION_KEYS = [
  "payroll:read",
  "payroll:read_own",
  "payroll:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof PAYROLL_PERMISSION_KEYS)[number], string>> = {
  "payroll:read": "全ての従業員の給与の結果と、月ごとの合計を参照する",
  "payroll:read_own": "本人の給与の結果を参照する",
  "payroll:write": "給与を計算した外の仕組みから受け取った結果を記録し、訂正し、取り消す",
}

export const PAYROLL_PERMISSION_ENTRIES = PAYROLL_PERMISSION_KEYS.map((key) => ({
  key,
  category: "payroll",
  featureKey: "payroll",
  description: DESCRIPTIONS[key],
}))
