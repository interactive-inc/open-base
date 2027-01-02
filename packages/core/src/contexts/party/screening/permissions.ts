export const SCREENING_PERMISSION_KEYS = [
  "screening:read",
  "screening:request",
  "screening:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof SCREENING_PERMISSION_KEYS)[number], string>> = {
  "screening:read": "取引前の確認の依頼と結果を参照する",
  "screening:request": "相手の確認を頼む。頼んだ後の結果は返さない",
  "screening:write": "確認の結果を記録し、直し、取り消し、結果の無い依頼を消す",
}

export const SCREENING_PERMISSION_ENTRIES = SCREENING_PERMISSION_KEYS.map((key) => ({
  key,
  category: "screening",
  featureKey: "screening",
  description: DESCRIPTIONS[key],
}))
