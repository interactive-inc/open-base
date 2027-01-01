export const INVENTORY_PERMISSION_KEYS = [
  "inventory:read",
  "inventory:write",
  "inventory:movement",
  "inventory:stocktake",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof INVENTORY_PERMISSION_KEYS)[number], string>> = {
  "inventory:read":
    "在庫の品目、置き場、入出庫、引当、出荷、棚卸、ある日の在庫の数と評価を参照する。読んだ識別子と版を監査に残す",
  "inventory:write": "在庫の品目と置き場を登録して版を足す",
  "inventory:movement": "入出庫、移動、調整を記録し、引当、出荷指示、出荷と引当の解除を行う",
  "inventory:stocktake": "棚卸の数えた数量を記録し、確定と訂正で棚卸の差異の調整を足す",
}

export const INVENTORY_PERMISSION_ENTRIES = INVENTORY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "inventory",
  featureKey: "inventory",
  description: DESCRIPTIONS[key],
}))
