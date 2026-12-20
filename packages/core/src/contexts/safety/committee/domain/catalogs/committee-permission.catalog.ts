export const COMMITTEE_PERMISSION_KEYS = ["committee:read", "committee:write"] as const

const DESCRIPTIONS: Readonly<Record<(typeof COMMITTEE_PERMISSION_KEYS)[number], string>> = {
  "committee:read":
    "安全委員会と衛生委員会の構成、開催と議事の記録を参照する。読んだ識別子と版を監査に残す",
  "committee:write": "委員会の構成の版と、開催ごとの議事と周知の記録を残す",
}

export const COMMITTEE_PERMISSION_ENTRIES = COMMITTEE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "committee",
  featureKey: "committee",
  description: DESCRIPTIONS[key],
}))
