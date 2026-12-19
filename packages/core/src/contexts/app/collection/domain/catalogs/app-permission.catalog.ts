export const APP_PERMISSION_KEYS = [
  "apps:read",
  "apps:write",
  "apps:design",
  "apps:publish",
  "apps:manage",
] as const
export const APP_PERMISSION_ENTRIES = APP_PERMISSION_KEYS.map((key) => ({
  key,
  category: "apps",
  featureKey: "apps",
  description: {
    "apps:read": "公開アプリの許可された記録を検索する",
    "apps:write": "本人の記録を作成し終了する",
    "apps:design": "アプリの定義を提案する",
    "apps:publish": "アプリの版を公開する",
    "apps:manage": "アプリの非公開項目と代理登録・訂正を管理する",
  }[key],
}))
