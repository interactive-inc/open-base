export const ROUTINE_PERMISSION_KEYS = ["routine:read", "routine:manage", "routine:record"] as const
export const ROUTINE_PERMISSION_ENTRIES = ROUTINE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "routine",
  featureKey: "routine",
  description: {
    "routine:read": "業務定義と実行履歴を参照する",
    "routine:manage": "業務定義を管理する",
    "routine:record": "担当業務の実行結果を記録する",
  }[key],
}))
