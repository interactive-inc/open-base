export const SHIFT_PERMISSION_KEYS = ["shift:read", "shift:read:all", "shift:write"] as const

const DESCRIPTIONS: Readonly<Record<(typeof SHIFT_PERMISSION_KEYS)[number], string>> = {
  "shift:read": "勤務実績台帳を参照する",
  "shift:read:all": "全員の勤務実績を参照する。shift:read と一緒に付ける",
  "shift:write": "勤務実績台帳を管理する",
}

export const SHIFT_PERMISSION_ENTRIES = SHIFT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "shift",
  featureKey: "shift",
  description: DESCRIPTIONS[key],
}))
