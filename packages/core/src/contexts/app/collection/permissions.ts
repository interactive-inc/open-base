export const COLLECTION_PERMISSION_KEYS = [
  "collection:read",
  "collection:write",
  "collection:design",
  "collection:publish",
  "collection:manage",
] as const
export const COLLECTION_PERMISSION_ENTRIES = COLLECTION_PERMISSION_KEYS.map((key) => ({
  key,
  category: "collection",
  featureKey: "collection",
  description: {
    "collection:read": "公開アプリの許可された記録を検索する",
    "collection:write": "本人の記録を作成し終了する",
    "collection:design": "アプリの定義を提案する",
    "collection:publish": "アプリの版を公開する",
    "collection:manage": "アプリの非公開項目と代理登録・訂正を管理する",
  }[key],
}))
