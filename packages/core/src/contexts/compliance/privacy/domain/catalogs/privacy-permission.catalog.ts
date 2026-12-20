export const PRIVACY_PERMISSION_KEYS = [
  "privacy:read",
  "privacy:write",
  "privacy:disclose",
  "privacy:erase",
  "privacy:provision:read",
  "privacy:provision:write",
  "privacy:notice:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof PRIVACY_PERMISSION_KEYS)[number], string>> = {
  "privacy:read": "個人情報の請求、本人確認と対応の記録、保有個人データの公表事項を参照する",
  "privacy:write":
    "個人情報の請求を受け付けて状態を進め、本人確認、訂正の参照、利用の停止の範囲を記録する",
  "privacy:disclose":
    "請求に応じて本人の記録を書き出し、書き出した記録の識別子と版を残す。書き出しを監査に残す",
  "privacy:erase":
    "請求に応じて、消去を所有する業務の消去の手続きに引き渡し、消せない理由を記録する",
  "privacy:provision:read": "個人データの第三者提供と第三者からの受領の記録を参照する",
  "privacy:provision:write": "個人データの第三者提供と第三者からの受領の記録を作り、訂正する",
  "privacy:notice:write": "保有個人データの公表事項の版を足す",
}

export const PRIVACY_PERMISSION_ENTRIES = PRIVACY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "privacy",
  featureKey: "privacy",
  description: DESCRIPTIONS[key],
}))
