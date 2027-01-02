export const PAYMENT_REQUEST_PERMISSION_KEYS = [
  "payment_request:read",
  "payment_request:request",
  "payment_request:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof PAYMENT_REQUEST_PERMISSION_KEYS)[number], string>> = {
  "payment_request:read": "全ての支払依頼と、その証憑を参照する",
  "payment_request:request":
    "支払を依頼し、自分の依頼を参照し、直し、取り下げ、承認を受けた後に承認と取り消しを記録する",
  "payment_request:write": "ほかの人の支払依頼も、承認と取り消しを記録し、取り下げる",
}

export const PAYMENT_REQUEST_PERMISSION_ENTRIES = PAYMENT_REQUEST_PERMISSION_KEYS.map((key) => ({
  key,
  category: "payment_request",
  featureKey: "payment-request",
  description: DESCRIPTIONS[key],
}))
