export const LEAD_PERMISSION_KEYS = ["lead:read", "lead:write"] as const

export const LEAD_PERMISSION_ENTRIES = LEAD_PERMISSION_KEYS.map((key) => ({
  key,
  category: "lead",
  featureKey: "lead",
  description:
    key === "lead:read"
      ? "リードの氏名、連絡の手段、状態、断られた記録を参照する"
      : "リードを登録し、直し、対象外にし、消す",
}))
