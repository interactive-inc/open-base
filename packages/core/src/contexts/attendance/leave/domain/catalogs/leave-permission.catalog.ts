export const LEAVE_PERMISSION_KEYS = ["leave:read", "leave:write"] as const
export const LEAVE_PERMISSION_ENTRIES = LEAVE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "leave",
  featureKey: "attendance",
  description: key === "leave:read" ? "休暇台帳を参照する" : "休暇台帳を管理する",
}))
