export const RESPONSE_PERMISSION_KEYS = ["response:read", "response:write"] as const
export const RESPONSE_PERMISSION_ENTRIES = RESPONSE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "response",
  featureKey: "development",
  description: key === "response:read" ? "回答台帳を参照する" : "回答台帳を管理する",
}))
