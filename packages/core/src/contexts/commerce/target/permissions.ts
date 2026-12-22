export const TARGET_PERMISSION_KEYS = ["target:read", "target:write"] as const

const descriptions: Readonly<Record<(typeof TARGET_PERMISSION_KEYS)[number], string>> = {
  "target:read": "閲覧の範囲に入る営業目標、期間の確度、見込みの写しと達成の見通しを参照する",
  "target:write":
    "営業目標と期間の確度を登録し、自分が登録したか責任者の目標を変更して見込みの写しを取る",
}

export const TARGET_PERMISSION_ENTRIES = TARGET_PERMISSION_KEYS.map((key) => ({
  key,
  category: "target",
  featureKey: "target",
  description: descriptions[key],
}))
