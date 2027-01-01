export const PROJECT_PERMISSION_KEYS = [
  "project:read",
  "project:read:all",
  "project:write",
  "project:record",
] as const

export const PROJECT_PERMISSION_ENTRIES = PROJECT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "project",
  featureKey: "project",
  description: {
    "project:read": "公開範囲に含まれる案件と、自分の案件工数を参照する",
    "project:read:all": "全員の案件工数を参照する。project:read と一緒に付ける",
    "project:write": "クライアント案件を管理する",
    "project:record": "自分の案件工数を登録・訂正する",
  }[key],
}))
