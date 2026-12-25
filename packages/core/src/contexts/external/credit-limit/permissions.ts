export const CREDIT_LIMIT_PERMISSION_KEYS = [
  "credit_limit:read",
  "credit_limit:request",
  "credit_limit:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof CREDIT_LIMIT_PERMISSION_KEYS)[number], string>> = {
  "credit_limit:read": "取引先に掛けで売る限度額と、全ての申請を参照する",
  "credit_limit:request": "限度額を申請し、自分の申請を参照し、直し、取り下げる",
  "credit_limit:write": "承認を受けた申請を限度額として記録する",
}

export const CREDIT_LIMIT_PERMISSION_ENTRIES = CREDIT_LIMIT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "credit_limit",
  featureKey: "credit-limit",
  description: DESCRIPTIONS[key],
}))
