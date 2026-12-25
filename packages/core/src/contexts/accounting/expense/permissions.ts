export const EXPENSE_PERMISSION_KEYS = [
  "expense:read",
  "expense:write",
  "expense:audit",
  "expense:settle",
] as const
const DESCRIPTIONS: Readonly<Record<(typeof EXPENSE_PERMISSION_KEYS)[number], string>> = {
  "expense:read":
    "自分が立て替えた経費と証憑、自分が判断する申請の版の証憑を参照する。経費のどの操作にも要る",
  "expense:write":
    "自分が立て替えた経費を証憑とともに下書き、訂正、取り下げし、承認を受けた版を記録する",
  "expense:audit": "全員の経費と証憑を参照し、日付、金額、取引先で検索する",
  "expense:settle":
    "全員の経費を参照し、承認を受けた経費の取消、払い戻した事実の記録、他人の経費の承認の記録と取り下げをする",
}
export const EXPENSE_PERMISSION_ENTRIES = EXPENSE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "expense",
  featureKey: "expense",
  description: DESCRIPTIONS[key],
}))
