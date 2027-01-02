export const SURVEY_PERMISSION_KEYS = ["survey:read", "survey:write"] as const
export const SURVEY_PERMISSION_ENTRIES = SURVEY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "survey",
  featureKey: "survey",
  description: key === "survey:read" ? "調査台帳を参照する" : "調査台帳を管理する",
}))

export const SURVEY_RESPONSE_PERMISSION_KEYS = [
  "survey_response:read",
  "survey_response:write",
] as const
export const SURVEY_RESPONSE_PERMISSION_ENTRIES = SURVEY_RESPONSE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "survey_response",
  featureKey: "survey",
  description: key === "survey_response:read" ? "回答台帳を参照する" : "回答台帳を管理する",
}))
