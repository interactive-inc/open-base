export const REVENUE_PERMISSION_KEYS = ["revenue:read", "revenue:write"] as const

export const REVENUE_PERMISSION_ENTRIES = REVENUE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "revenue",
  featureKey: "revenue",
  description:
    key === "revenue:read"
      ? "月ごとの売上の予定と、計上した記録を参照する"
      : "月ごとの売上の予定を作り、直し、計上したことを記録する",
}))
