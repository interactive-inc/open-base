export const DEVELOPMENT_PERMISSION_KEYS = ["development:read", "development:write"] as const
export const DEVELOPMENT_PERMISSION_ENTRIES = DEVELOPMENT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "development",
  featureKey: "development",
  description: key === "development:read" ? "育成台帳を参照する" : "育成台帳を管理する",
}))
