export const ARTICLE_PERMISSION_KEYS = ["article:read", "article:write", "article:verify"] as const
export const ARTICLE_PERMISSION_ENTRIES = ARTICLE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "article",
  featureKey: "knowledge",
  description:
    key === "article:verify"
      ? "知識の原文照合を記録する"
      : key === "article:read"
        ? "知識台帳を参照する"
        : "知識台帳を管理する",
}))
