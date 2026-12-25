export const CONTRACT_PERMISSION_KEYS = ["contract:read", "contract:write"] as const
export const CONTRACT_PERMISSION_ENTRIES = CONTRACT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "contract",
  featureKey: "contract",
  description: key === "contract:read" ? "契約台帳と原本を参照する" : "契約台帳を管理する",
}))
