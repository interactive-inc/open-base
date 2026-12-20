export const INCIDENT_PERMISSION_KEYS = [
  "incident:read",
  "incident:write",
  "incident:judge",
  "incident:report",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof INCIDENT_PERMISSION_KEYS)[number], string>> = {
  "incident:read":
    "事故と漏えいの記録、経過、報告の要否の判定、報告と通知の記録、期限を参照する。読んだ識別子と版を監査に残す",
  "incident:write": "事故を登録して版を足し、対応の経過を追記し、担当者に期限を知らせる",
  "incident:judge":
    "報告の要否の判定を、使った事実と判定した日時とともに記録し、理由を付けて改める",
  "incident:report": "委員会への報告と本人への通知を送った記録を残す。送ることはしない",
}

export const INCIDENT_PERMISSION_ENTRIES = INCIDENT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "incident",
  featureKey: "incident",
  description: DESCRIPTIONS[key],
}))
