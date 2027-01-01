export const DRIVING_PERMISSION_KEYS = [
  "driving:read",
  "driving:read:all",
  "driving:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof DRIVING_PERMISSION_KEYS)[number], string>> = {
  "driving:read":
    "安全運転管理者の選任、本人の酒気帯びの確認、運行計画、点呼、安全教育、運転の日誌、検知器と点検の記録を参照する。選任された管理者は全員の確認を読める。読んだ識別子と版を監査に残す",
  "driving:read:all":
    "全員の酒気帯びの確認、運行計画、点呼と安全教育を参照する。driving:read と一緒に付ける",
  "driving:write":
    "安全運転管理者の選任、酒気帯びの確認、運転の日誌、検知器と点検の記録を版で残す。選任中の管理者は運行計画、点呼と安全教育も記録できる",
}

export const DRIVING_PERMISSION_ENTRIES = DRIVING_PERMISSION_KEYS.map((key) => ({
  key,
  category: "driving",
  featureKey: "driving",
  description: DESCRIPTIONS[key],
}))
