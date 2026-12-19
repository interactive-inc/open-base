export const ACTIVITY_PERMISSION_KEYS = ["activity:read", "activity:write"] as const
export const ACTIVITY_PERMISSION_ENTRIES = ACTIVITY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "activity",
  featureKey: "activity",
  description: key === "activity:read" ? "営業活動台帳を参照する" : "営業活動台帳を管理する",
}))
