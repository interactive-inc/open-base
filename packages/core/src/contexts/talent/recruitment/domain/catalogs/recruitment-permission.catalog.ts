export const RECRUITMENT_PERMISSION_KEYS = [
  "recruitment:read",
  "recruitment:write",
  "recruitment:erase",
] as const
const DESCRIPTIONS: Readonly<Record<(typeof RECRUITMENT_PERMISSION_KEYS)[number], string>> = {
  "recruitment:read": "選考に関わる求人の候補者と応募を参照する",
  "recruitment:write": "求人と、選考に関わる求人の応募を管理する",
  "recruitment:erase": "選考を終えた候補者の情報を消去する",
}
export const RECRUITMENT_PERMISSION_ENTRIES = RECRUITMENT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "recruitment",
  featureKey: "recruitment",
  description: DESCRIPTIONS[key],
}))
