import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"

type Actor = Readonly<{ permissionKeys: ReadonlySet<string> }>

type Feature = Readonly<{
  key:
    | "campaign"
    | "contact"
    | "contract"
    | "journal"
    | "lead"
    | "tax"
    | "counterparty"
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
    | "shareholder"
    | "vehicle"
  message: string
}>

/** 参照先の業務が無効か、読む権限が無ければ、参照先の有無を答えずに断る。 */
export function requireReadableFeature(c: Context<HonoEnv>, actor: Actor, feature: Feature): void {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })

  if (disabled.includes(feature.key) || !actor.permissionKeys.has(`${feature.key}:read`)) {
    throw new HTTPException(403, { message: feature.message })
  }
}
