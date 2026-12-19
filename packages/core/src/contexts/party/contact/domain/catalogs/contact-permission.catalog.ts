export const CONTACT_PERMISSION_KEYS = ["contact:read", "contact:write"] as const
export const CONTACT_PERMISSION_ENTRIES = CONTACT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "contact",
  featureKey: "customer",
  description: key === "contact:read" ? "社外担当者台帳を参照する" : "社外担当者台帳を管理する",
}))
