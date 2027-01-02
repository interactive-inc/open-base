export const CASH_PERMISSION_KEYS = ["cash:read", "cash:write"] as const

const DESCRIPTIONS: Readonly<Record<(typeof CASH_PERMISSION_KEYS)[number], string>> = {
  "cash:read": "自社の口座、確かめた残高、入出金、照合と資金の見通しを参照する",
  "cash:write": "自社の口座、確かめた残高、入出金を記録し、訂正し、取り消す",
}

export const CASH_PERMISSION_ENTRIES = CASH_PERMISSION_KEYS.map((key) => ({
  key,
  category: "cash",
  featureKey: "cash",
  description: DESCRIPTIONS[key],
}))
