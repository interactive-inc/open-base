export const VEHICLE_PERMISSION_KEYS = ["vehicle:read", "vehicle:write"] as const

const DESCRIPTIONS: Readonly<Record<(typeof VEHICLE_PERMISSION_KEYS)[number], string>> = {
  "vehicle:read": "社用車の台帳を参照する。読んだ識別子と版を監査に残す",
  "vehicle:write": "社用車の登録、変更、手放した記録を版で残す",
}

export const VEHICLE_PERMISSION_ENTRIES = VEHICLE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "vehicle",
  featureKey: "vehicle",
  description: DESCRIPTIONS[key],
}))
