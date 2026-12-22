export const DOCUMENT_PERMISSION_KEYS = [
  "document:read",
  "document:write",
  "document:verify",
] as const
export const DOCUMENT_PERMISSION_ENTRIES = DOCUMENT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "document",
  featureKey: "document",
  description:
    key === "document:verify"
      ? "知識の原文照合を記録する"
      : key === "document:read"
        ? "知識台帳を参照する"
        : "知識台帳を管理する",
}))
