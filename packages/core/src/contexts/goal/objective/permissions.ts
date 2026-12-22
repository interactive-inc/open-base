export const OBJECTIVE_PERMISSION_KEYS = [
  "objective:read",
  "objective:write",
  "objective:record",
] as const

const descriptions: Readonly<Record<(typeof OBJECTIVE_PERMISSION_KEYS)[number], string>> = {
  "objective:read": "閲覧の範囲に入る会社と組織の目標、指標、実績値を参照する",
  "objective:write": "会社と組織の目標と指標を登録し、自分が登録したか責任者の目標を変更する",
  "objective:record": "閲覧の範囲に入る目標の指標に実績値を記録し、訂正する",
}

export const OBJECTIVE_PERMISSION_ENTRIES = OBJECTIVE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "objective",
  featureKey: "objective",
  description: descriptions[key],
}))
