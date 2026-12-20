export const BUDGET_PERMISSION_KEYS = ["budget:read", "budget:write"] as const

const descriptions: Readonly<Record<(typeof BUDGET_PERMISSION_KEYS)[number], string>> = {
  "budget:read": "予算の版と、確定した予算と締めた月の仕訳の実績との差を参照する",
  "budget:write": "予算を下書きし、本人以外の承認を受けた版を確定し、確定していない予算を取り消す",
}

export const BUDGET_PERMISSION_ENTRIES = BUDGET_PERMISSION_KEYS.map((key) => ({
  key,
  category: "budget",
  featureKey: "budget",
  description: descriptions[key],
}))
