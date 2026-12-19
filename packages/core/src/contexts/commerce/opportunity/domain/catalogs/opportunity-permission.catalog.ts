export const OPPORTUNITY_PERMISSION_KEYS = ["opportunity:read", "opportunity:write"] as const
export const OPPORTUNITY_PERMISSION_ENTRIES = OPPORTUNITY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "opportunity",
  featureKey: "opportunity",
  description: key === "opportunity:read" ? "商談台帳を参照する" : "商談台帳を管理する",
}))
