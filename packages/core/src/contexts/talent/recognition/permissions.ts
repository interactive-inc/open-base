export const RECOGNITION_PERMISSION_KEYS = ["recognition:read", "recognition:write"] as const
export const RECOGNITION_PERMISSION_ENTRIES = RECOGNITION_PERMISSION_KEYS.map((key) => ({
  key,
  category: "recognition",
  featureKey: "recognition",
  description: key === "recognition:read" ? "称賛台帳を参照する" : "称賛台帳を管理する",
}))
