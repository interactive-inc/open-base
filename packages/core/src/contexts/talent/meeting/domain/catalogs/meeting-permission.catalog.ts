export const MEETING_PERMISSION_KEYS = ["meeting:read", "meeting:write"] as const
export const MEETING_PERMISSION_ENTRIES = MEETING_PERMISSION_KEYS.map((key) => ({
  key,
  category: "meeting",
  featureKey: "development",
  description: key === "meeting:read" ? "面談台帳を参照する" : "面談台帳を管理する",
}))
