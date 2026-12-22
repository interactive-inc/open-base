export const ANNOUNCEMENT_PERMISSION_KEYS = [
  "announcement:read",
  "announcement:acknowledge",
  "announcement:write",
] as const
const DESCRIPTIONS: Readonly<Record<(typeof ANNOUNCEMENT_PERMISSION_KEYS)[number], string>> = {
  "announcement:read": "自分が対象者に入った掲載中の告知を読む。告知のどの操作にも要る",
  "announcement:acknowledge": "自分が対象者に入った告知を確認したことを記録する",
  "announcement:write":
    "告知を下書き、掲載、訂正、取り下げし、すべての告知と確認の状況を読み、未確認の人に知らせる",
}
export const ANNOUNCEMENT_PERMISSION_ENTRIES = ANNOUNCEMENT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "announcement",
  featureKey: "announcement",
  description: DESCRIPTIONS[key],
}))
