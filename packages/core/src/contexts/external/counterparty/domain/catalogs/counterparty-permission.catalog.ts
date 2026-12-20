export const COUNTERPARTY_PERMISSION_KEYS = ["counterparty:read", "counterparty:write"] as const
export const COUNTERPARTY_PERMISSION_ENTRIES = COUNTERPARTY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "counterparty",
  featureKey: "counterparty",
  description: key === "counterparty:read" ? "顧客台帳を参照する" : "顧客台帳を管理する",
}))
