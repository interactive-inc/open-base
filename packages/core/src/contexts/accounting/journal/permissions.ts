export const JOURNAL_PERMISSION_KEYS = [
  "journal:read",
  "journal:write",
  "journal:chart",
  "journal:close",
] as const
const DESCRIPTIONS: Readonly<Record<(typeof JOURNAL_PERMISSION_KEYS)[number], string>> = {
  "journal:read": "勘定科目、仕訳と証憑、総勘定元帳、補助簿、試算表、締めを参照する",
  "journal:write": "仕訳を下書きし、承認を受けた下書きを計上する",
  "journal:chart": "勘定科目と補助科目の体系を管理する",
  "journal:close": "月と年度の締めと締めの解除を申請し、承認を受けて確定する",
}
export const JOURNAL_PERMISSION_ENTRIES = JOURNAL_PERMISSION_KEYS.map((key) => ({
  key,
  category: "journal",
  featureKey: "journal",
  description: DESCRIPTIONS[key],
}))
