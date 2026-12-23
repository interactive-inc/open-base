import { CurrentCustomerExtensions } from "@open-base/core/external/counterparty/interface/queries/current-customer-extensions"
import { CurrentOfferingExtensions } from "@open-base/core/catalog/offering/interface/queries/current-offering-extensions"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"

export function requireExtensionAccess(
  env: HonoEnv["Bindings"],
  keys: ReadonlySet<string>,
  machine: boolean,
  permission: string,
  target: { appId?: string; recordId?: string; action: string },
) {
  if (!target.appId?.startsWith("ext:")) {
    return
  }
  if (target.action === "close" || target.action === "void") {
    throw new HTTPException(422)
  }
  // 拡張台帳のIDは保存済みの記録と結び付くため、機能キーと権限はcontextの名前へ写す。
  const extension = target.appId.slice(4)
  const key =
    extension === "customer" ? "counterparty" : extension === "offering" ? "offering" : null
  if (key === null) {
    throw new HTTPException(403)
  }
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: env.DISABLED_DEFAULT_APPS,
  })
  if (
    machine ||
    disabled.includes(key) ||
    !keys.has(key + ":read") ||
    (permission !== "collection:read" && !keys.has(key + ":write"))
  ) {
    throw new HTTPException(403)
  }
  const source = (
    key === "counterparty" ? new CurrentCustomerExtensions() : new CurrentOfferingExtensions()
  ).execute()
  return {
    source,
    guard: target.recordId
      ? toD1Statement(
          env.DB,
          sql`SELECT CASE WHEN EXISTS(SELECT 1 FROM (${source}) WHERE record_id=${target.recordId} AND status='active') THEN 1 ELSE json_extract('{}','extension_target_unavailable') END`,
        )
      : null,
  }
}
