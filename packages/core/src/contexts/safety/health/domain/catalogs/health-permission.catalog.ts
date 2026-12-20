/**
 * 健康の情報の担当者の指定を扱う権限。どの権限も健康の記録と閲覧の記録を読ませない。記録に触れられるのは、指定を受けて
 * 受諾した担当者の人の本人だけで、権限では与えられない。
 */
export const HEALTH_PERMISSION_KEYS = [
  "health:designation:read",
  "health:designation:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof HEALTH_PERMISSION_KEYS)[number], string>> = {
  "health:designation:read": "健康の情報の担当者の指定と解除の履歴を参照する。健康の記録は読めない",
  "health:designation:write":
    "担当者の指定の案を書き、承認を受けた指定と解除を記録する。健康の記録は読めない",
}

export const HEALTH_PERMISSION_ENTRIES = HEALTH_PERMISSION_KEYS.map((key) => ({
  key,
  category: "health",
  featureKey: "health",
  description: DESCRIPTIONS[key],
}))
