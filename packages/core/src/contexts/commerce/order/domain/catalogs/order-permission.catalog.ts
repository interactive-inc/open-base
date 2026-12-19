export const ORDER_PERMISSION_KEYS = ["order:read", "order:write"] as const
export const ORDER_PERMISSION_ENTRIES = ORDER_PERMISSION_KEYS.map((key) => ({
  key,
  category: "order",
  featureKey: "sales",
  description: key === "order:read" ? "受注台帳を参照する" : "受注台帳を管理する",
}))
