export const REGULATION_PERMISSION_KEYS = [
  "regulation:acknowledge",
  "regulation:read",
  "regulation:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof REGULATION_PERMISSION_KEYS)[number], string>> = {
  "regulation:acknowledge":
    "ある日に有効で周知を記録した規程と協定の版と原本を読み、自分がその版を確認したことを記録する",
  "regulation:read":
    "規程と協定のすべての版と原本、周知や届出などの手続きの記録、従業員の確認を読む",
  "regulation:write":
    "規程と協定の版を下書きし、本人以外の承認を受けた版を確定し、周知や届出などの手続きを記録する",
}

export const REGULATION_PERMISSION_ENTRIES = REGULATION_PERMISSION_KEYS.map((key) => ({
  key,
  category: "regulation",
  featureKey: "regulation",
  description: DESCRIPTIONS[key],
}))
