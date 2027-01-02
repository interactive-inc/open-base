export const PROFITABILITY_PERMISSION_KEYS = ["profitability:read", "profitability:write"] as const

const DESCRIPTIONS: Readonly<Record<(typeof PROFITABILITY_PERMISSION_KEYS)[number], string>> = {
  "profitability:read": "案件と商品の採算と、標準の時間単価を参照する",
  "profitability:write": "工数を原価に直す標準の時間単価を登録し、訂正し、取り消す",
}

export const PROFITABILITY_PERMISSION_ENTRIES = PROFITABILITY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "profitability",
  featureKey: "profitability",
  description: DESCRIPTIONS[key],
}))
