export const ACTIVITY_PERMISSION_KEYS = ["activity:read", "activity:write"] as const
export const ACTIVITY_PERMISSION_ENTRIES = ACTIVITY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "activity",
  featureKey: "activity",
  description: key === "activity:read" ? "活動を参照する" : "活動を記録する",
}))
