export const RESOLUTION_PERMISSION_KEYS = [
  "resolution:read",
  "resolution:write",
  "resolution:decide",
  "resolution:inspection",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof RESOLUTION_PERMISSION_KEYS)[number], string>> = {
  "resolution:read":
    "株主総会と取締役会の会議、決議、議事録と署名、決議の省略の提案と意思表示、定款の定め、閲覧と謄写の請求を参照する。請求者の名前は返さず、読んだ識別子と版を監査に残す",
  "resolution:write":
    "会議の版、議事録の下書き、署名の検証の結果、決議の省略の提案、定款の定めの版を記録する",
  "resolution:decide":
    "議題ごとの決議の結果、議事録の確定、決議の省略への同意と異議を記録する。人が本人のセッションで行う",
  "resolution:inspection":
    "議事録と決議の省略の書面の閲覧と謄写の請求と、応じたか拒んだかを記録し、請求者の名前を参照する。拒んだ記録は人が本人のセッションで行う",
}

export const RESOLUTION_PERMISSION_ENTRIES = RESOLUTION_PERMISSION_KEYS.map((key) => ({
  key,
  category: "resolution",
  featureKey: "resolution",
  description: DESCRIPTIONS[key],
}))
