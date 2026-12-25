export const SIGNATURE_PERMISSION_KEYS = ["signature:read", "signature:write"] as const
export const SIGNATURE_PERMISSION_ENTRIES = SIGNATURE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "signature",
  featureKey: "signature",
  description:
    key === "signature:read"
      ? "署名の記録と書類を参照する"
      : "署名の準備、送付、締結、取り消しを記録する",
}))
