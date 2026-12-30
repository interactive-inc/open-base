export const SCHEDULE_PERMISSION_KEYS = [
  "schedule:read",
  "schedule:read:all",
  "schedule:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof SCHEDULE_PERMISSION_KEYS)[number], string>> = {
  "schedule:read": "勤務予定台帳を参照する",
  "schedule:read:all": "全員の勤務予定と残業の申請を参照する。schedule:read と一緒に付ける",
  "schedule:write": "勤務予定台帳を管理する",
}

export const SCHEDULE_PERMISSION_ENTRIES = SCHEDULE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "schedule",
  featureKey: "schedule",
  description: DESCRIPTIONS[key],
}))
