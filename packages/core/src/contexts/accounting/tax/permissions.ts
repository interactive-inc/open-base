export const TAX_PERMISSION_KEYS = ["tax:read", "tax:write"] as const
const DESCRIPTIONS: Readonly<Record<(typeof TAX_PERMISSION_KEYS)[number], string>> = {
  "tax:read": "消費税の規則と登録情報を参照し、税額と控除の割合を計算する",
  "tax:write": "自社と取引先の消費税の登録情報を管理する",
}
export const TAX_PERMISSION_ENTRIES = TAX_PERMISSION_KEYS.map((key) => ({
  key,
  category: "tax",
  featureKey: "tax",
  description: DESCRIPTIONS[key],
}))
