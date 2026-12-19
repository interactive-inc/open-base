export const ASSET_PERMISSION_KEYS = ["asset:read", "asset:write"] as const
export const ASSET_PERMISSION_ENTRIES = ASSET_PERMISSION_KEYS.map((key) => ({
  key,
  category: "asset",
  featureKey: "assets",
  description: key === "asset:read" ? "備品台帳を参照する" : "備品台帳を管理する",
}))
