export const QUOTATION_PERMISSION_KEYS = ["quotation:read", "quotation:write"] as const
export const QUOTATION_PERMISSION_ENTRIES = QUOTATION_PERMISSION_KEYS.map((key) => ({
  key,
  category: "quotation",
  featureKey: "quotation",
  description: key === "quotation:read" ? "見積台帳を参照する" : "見積台帳を管理する",
}))
