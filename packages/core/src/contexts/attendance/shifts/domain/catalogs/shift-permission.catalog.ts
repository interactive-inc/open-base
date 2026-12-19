export const SHIFT_PERMISSION_KEYS = ["shift:read", "shift:write"] as const
export const SHIFT_PERMISSION_ENTRIES = SHIFT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "shift",
  featureKey: "attendance",
  description: key === "shift:read" ? "勤務実績台帳を参照する" : "勤務実績台帳を管理する",
}))
