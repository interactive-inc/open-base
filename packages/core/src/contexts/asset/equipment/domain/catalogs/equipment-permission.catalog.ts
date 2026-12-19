export const EQUIPMENT_PERMISSION_KEYS = ["equipment:read", "equipment:write"] as const
export const EQUIPMENT_PERMISSION_ENTRIES = EQUIPMENT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "equipment",
  featureKey: "equipment",
  description: key === "equipment:read" ? "備品台帳を参照する" : "備品台帳を管理する",
}))
