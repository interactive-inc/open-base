export const SURVEY_PERMISSION_KEYS = ["survey:read", "survey:write"] as const
export const SURVEY_PERMISSION_ENTRIES = SURVEY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "survey",
  featureKey: "development",
  description: key === "survey:read" ? "調査台帳を参照する" : "調査台帳を管理する",
}))
