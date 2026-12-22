export const REVIEW_PERMISSION_KEYS = [
  "review:manage",
  "review:read",
  "review:read:all",
  "review:write",
  "review:decide",
] as const
export const REVIEW_PERMISSION_ENTRIES = REVIEW_PERMISSION_KEYS.map((key) => ({
  key,
  category: "review",
  featureKey: "review",
  description: {
    "review:manage": "評価期間と承認規程を作成する",
    "review:read": "本人または判断対象の評価を読む",
    "review:read:all": "全社の評価と履歴を読む",
    "review:write": "本人の目標と自己評価を提出する",
    "review:decide": "会社上の資格がある評価を判断する",
  }[key],
}))
