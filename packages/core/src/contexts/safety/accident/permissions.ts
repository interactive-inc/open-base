export const ACCIDENT_PERMISSION_KEYS = ["accident:read", "accident:write"] as const

const DESCRIPTIONS: Readonly<Record<(typeof ACCIDENT_PERMISSION_KEYS)[number], string>> = {
  "accident:read":
    "労働災害の記録と労働者死傷病報告を出した記録を参照する。読んだ識別子と版を監査に残す",
  "accident:write": "労働災害の記録の版と、労働者死傷病報告を出した日と参照を残す。報告は出さない",
}

export const ACCIDENT_PERMISSION_ENTRIES = ACCIDENT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "accident",
  featureKey: "accident",
  description: DESCRIPTIONS[key],
}))
