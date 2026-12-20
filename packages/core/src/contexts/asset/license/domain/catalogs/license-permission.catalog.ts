export const LICENSE_PERMISSION_KEYS = ["license:read", "license:write"] as const
export const LICENSE_PERMISSION_ENTRIES = LICENSE_PERMISSION_KEYS.map((key) => ({
  key,
  category: "license",
  featureKey: "license",
  description:
    key === "license:read"
      ? "ソフトウェアの契約と割当を参照する"
      : "ソフトウェアの契約と割当を管理する",
}))
