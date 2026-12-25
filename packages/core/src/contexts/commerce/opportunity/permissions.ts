export const OPPORTUNITY_PERMISSION_KEYS = [
  "opportunity:read",
  "opportunity:write",
  "opportunity:stage",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof OPPORTUNITY_PERMISSION_KEYS)[number], string>> = {
  "opportunity:read": "商談と商談の段階を参照する",
  "opportunity:write": "商談を登録し、直し、消す",
  "opportunity:stage": "商談の段階の名前、確度、並び順を決め、使わない段階を消す",
}

export const OPPORTUNITY_PERMISSION_ENTRIES = OPPORTUNITY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "opportunity",
  featureKey: "opportunity",
  description: DESCRIPTIONS[key],
}))
