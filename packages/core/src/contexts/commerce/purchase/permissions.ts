export const PURCHASE_PERMISSION_KEYS = ["purchase:read", "purchase:write"] as const
export const PURCHASE_PERMISSION_ENTRIES = PURCHASE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "purchase",
  featureKey: "purchase",
  description:
    key === "purchase:read" ? "購買と外注の台帳を参照する" : "購買と外注の台帳を管理する",
}))
