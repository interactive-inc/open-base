export const PLAN_PERMISSION_KEYS = ["plan:read", "plan:write", "plan:report"] as const

const descriptions: Readonly<Record<(typeof PLAN_PERMISSION_KEYS)[number], string>> = {
  "plan:read": "案件の工程、節目、依存、作業報告を全件参照する",
  "plan:write": "案件の工程と節目を登録し、予定、担当者、依存を変更する",
  "plan:report": "担当する工程に自分の作業報告を記録し、訂正する",
}

export const PLAN_PERMISSION_ENTRIES = PLAN_PERMISSION_KEYS.map((key) => ({
  key,
  category: "plan",
  featureKey: "plan",
  description: descriptions[key],
}))
