export const FEEDBACK_PERMISSION_KEYS = [
  "feedback:read",
  "feedback:write",
  "feedback:manage",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof FEEDBACK_PERMISSION_KEYS)[number], string>> = {
  "feedback:read": "自分が出した報告と返信、報告に付けるラベルを参照する",
  "feedback:write": "不具合、要望、調べごとを報告し、自分の報告に返信する",
  "feedback:manage":
    "全員の報告を参照して返信し、終了と再開、種類とラベルの変更、消去、ラベルの管理を行う。feedback:read と feedback:write と一緒に付ける",
}

export const FEEDBACK_PERMISSION_ENTRIES = FEEDBACK_PERMISSION_KEYS.map((key) => ({
  key,
  category: "feedback",
  featureKey: "feedback",
  description: DESCRIPTIONS[key],
}))
