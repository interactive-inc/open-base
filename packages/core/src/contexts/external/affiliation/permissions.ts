export const AFFILIATION_PERMISSION_KEYS = [
  "affiliation:read",
  "affiliation:write",
  "affiliation:note:read",
  "affiliation:note:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof AFFILIATION_PERMISSION_KEYS)[number], string>> = {
  "affiliation:read": "社外の人物の所属の期間と役職、相手側の決裁の流れでの役割と根拠を参照する",
  "affiliation:write": "社外の人物の所属、異動と退任、決裁の流れでの役割を記録し訂正する",
  "affiliation:note:read": "所属へのメモを読む。個人情報として、読んだメモの識別子と版を監査に残す",
  "affiliation:note:write": "所属へのメモを書き、訂正し、取り下げる",
}

export const AFFILIATION_PERMISSION_ENTRIES = AFFILIATION_PERMISSION_KEYS.map((key) => ({
  key,
  category: "affiliation",
  featureKey: "affiliation",
  description: DESCRIPTIONS[key],
}))
