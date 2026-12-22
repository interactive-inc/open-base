export const PROJECT_PERMISSION_KEYS = ["project:read", "project:write", "project:record"] as const

export const PROJECT_PERMISSION_ENTRIES = PROJECT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "project",
  featureKey: "project",
  description: {
    "project:read": "クライアント案件と工数を全件参照する",
    "project:write": "クライアント案件を管理する",
    "project:record": "自分の案件工数を登録・訂正する",
  }[key],
}))
