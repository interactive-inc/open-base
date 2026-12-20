export const DRIVING_PERMISSION_KEYS = ["driving:read", "driving:write"] as const

const DESCRIPTIONS: Readonly<Record<(typeof DRIVING_PERMISSION_KEYS)[number], string>> = {
  "driving:read":
    "安全運転管理者の選任、酒気帯びの確認、運転の日誌、検知器と点検の記録を参照する。読んだ識別子と版を監査に残す",
  "driving:write": "安全運転管理者の選任、酒気帯びの確認、運転の日誌、検知器と点検の記録を版で残す",
}

export const DRIVING_PERMISSION_ENTRIES = DRIVING_PERMISSION_KEYS.map((key) => ({
  key,
  category: "driving",
  featureKey: "driving",
  description: DESCRIPTIONS[key],
}))
