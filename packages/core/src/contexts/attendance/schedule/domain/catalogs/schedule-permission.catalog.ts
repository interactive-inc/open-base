export const SCHEDULE_PERMISSION_KEYS = ["schedule:read", "schedule:write"] as const
export const SCHEDULE_PERMISSION_ENTRIES = SCHEDULE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "schedule",
  featureKey: "attendance",
  description: key === "schedule:read" ? "勤務予定台帳を参照する" : "勤務予定台帳を管理する",
}))
