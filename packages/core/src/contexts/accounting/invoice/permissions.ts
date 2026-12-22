export const INVOICE_PERMISSION_KEYS = ["invoice:read", "invoice:write", "invoice:payment"] as const
const DESCRIPTIONS: Readonly<Record<(typeof INVOICE_PERMISSION_KEYS)[number], string>> = {
  "invoice:read": "請求書、返還の請求書、入金と消し込み、売掛金と期日を過ぎた請求を参照する",
  "invoice:write": "請求書と返還の請求書を下書きし、承認を受けて交付と取消をする",
  "invoice:payment": "入金を記録して請求書と消し込み、消し込みのやり直しと取消をする",
}
export const INVOICE_PERMISSION_ENTRIES = INVOICE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "invoice",
  featureKey: "invoice",
  description: DESCRIPTIONS[key],
}))
