export const BANK_ACCOUNT_PERMISSION_KEYS = ["bank_account:read", "bank_account:write"] as const

const DESCRIPTIONS: Readonly<Record<(typeof BANK_ACCOUNT_PERMISSION_KEYS)[number], string>> = {
  "bank_account:read": "取引先の口座の番号と名義を参照する",
  "bank_account:write": "取引先の口座を登録し、訂正し、消す",
}

export const BANK_ACCOUNT_PERMISSION_ENTRIES = BANK_ACCOUNT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "bank_account",
  featureKey: "bank-account",
  description: DESCRIPTIONS[key],
}))
