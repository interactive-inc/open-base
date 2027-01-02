import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"

type Actor = Readonly<{ permissionKeys: ReadonlySet<string> }>

type FeatureKey =
  | "affiliation"
  | "bank-account"
  | "billing"
  | "campaign"
  | "contact"
  | "contract"
  | "inventory"
  | "journal"
  | "lead"
  | "leave"
  | "tax"
  | "counterparty"
  | "equipment"
  | "inquiry"
  | "objective"
  | "offering"
  | "opportunity"
  | "order"
  | "organization"
  | "person"
  | "project"
  | "purchase"
  | "quotation"
  | "regulation"
  | "shareholder"
  | "vehicle"

/** 業務がこの配備で有効で、主体が読む権限を持つか。権限の名前は、機能の名前の区切りを下線に替えたもの。 */
export function isFeatureReadable(c: Context<HonoEnv>, actor: Actor, key: FeatureKey): boolean {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })

  return !disabled.includes(key) && actor.permissionKeys.has(`${key.replaceAll("-", "_")}:read`)
}
