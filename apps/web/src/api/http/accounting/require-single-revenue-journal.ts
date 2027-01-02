import type { Bindings } from "@/bindings"
import { HTTPException } from "hono/http-exception"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"

/** 交付日と売上月の両方から同じ売上を自動計上する設定は、新しい仕訳案を作る前に拒む。 */
export function requireSingleRevenueJournal(env: Bindings) {
  if (!env.REVENUE_JOURNAL_ACCOUNTS?.trim() || !env.INVOICE_JOURNAL_ACCOUNTS?.trim()) {
    return
  }
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: env.DISABLED_DEFAULT_APPS,
  })
  if (
    !disabled.includes("revenue") &&
    !disabled.includes("invoice") &&
    !disabled.includes("journal")
  ) {
    throw new HTTPException(503, { message: "revenue_journal_source_conflict" })
  }
}
