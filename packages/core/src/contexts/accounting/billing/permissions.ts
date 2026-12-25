export const BILLING_PERMISSION_KEYS = ["billing:read", "billing:write"] as const

export const BILLING_PERMISSION_ENTRIES = BILLING_PERMISSION_KEYS.map((key) => ({
  key,
  category: "billing",
  featureKey: "billing",
  description:
    key === "billing:read"
      ? "請求の予定と、請求した記録を参照する"
      : "請求の予定を作り、直し、請求したことを記録する",
}))
