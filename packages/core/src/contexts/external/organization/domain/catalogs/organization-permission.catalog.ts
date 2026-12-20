export const ORGANIZATION_PERMISSION_KEYS = [
  "organization:read",
  "organization:write",
  "organization:note:read",
  "organization:note:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof ORGANIZATION_PERMISSION_KEYS)[number], string>> = {
  "organization:read": "社外の組織と部署の版、ある日の組織図を参照する",
  "organization:write": "社外の組織と部署を登録し、改称、親の付け替え、統合、廃止を記録する",
  "organization:note:read": "社外の組織と部署へのメモを読む。読んだメモの識別子と版を監査に残す",
  "organization:note:write": "社外の組織と部署へのメモを書き、訂正し、取り下げる",
}

export const ORGANIZATION_PERMISSION_ENTRIES = ORGANIZATION_PERMISSION_KEYS.map((key) => ({
  key,
  category: "organization",
  featureKey: "organization",
  description: DESCRIPTIONS[key],
}))
