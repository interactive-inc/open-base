export const CAMPAIGN_PERMISSION_KEYS = ["campaign:read", "campaign:write"] as const

export const CAMPAIGN_PERMISSION_ENTRIES = CAMPAIGN_PERMISSION_KEYS.map((key) => ({
  key,
  category: "campaign",
  featureKey: "campaign",
  description: key === "campaign:read" ? "キャンペーンを参照する" : "キャンペーンを管理する",
}))
