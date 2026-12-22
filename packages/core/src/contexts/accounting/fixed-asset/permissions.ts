export const FIXED_ASSET_PERMISSION_KEYS = [
  "fixed_asset:read",
  "fixed_asset:write",
  "fixed_asset:depreciate",
  "fixed_asset:dispose",
] as const

const descriptions: Readonly<Record<(typeof FIXED_ASSET_PERMISSION_KEYS)[number], string>> = {
  "fixed_asset:read": "固定資産の台帳、償却の記録と予定、償却資産の申告の材料を参照する",
  "fixed_asset:write":
    "固定資産を登録し訂正する。承認の要る登録と訂正は、本人以外の承認を受けた申請で記録する",
  "fixed_asset:depreciate": "期間の償却を記録し、仕訳の下書きを作る",
  "fixed_asset:dispose": "除却と売却を申請し、本人以外の承認を受けた除却と売却を記録する",
}

export const FIXED_ASSET_PERMISSION_ENTRIES = FIXED_ASSET_PERMISSION_KEYS.map((key) => ({
  key,
  category: "fixed_asset",
  featureKey: "fixed-asset",
  description: descriptions[key],
}))
