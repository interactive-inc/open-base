import { RequireActiveContract } from "@open-base/core/commerce/contract/interface/queries/require-active-contract"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { HTTPException } from "hono/http-exception"

export function licenseContract(
  c: Context<HonoEnv>,
  actor: EmployedActor,
  today: string,
  reference: Readonly<{ id: string; revision: number; counterparty_id: string }>,
) {
  const contract = new RequireActiveContract(c)
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })

  if (disabled.includes("contract") || !actor.permissionKeys.has("contract:read")) {
    throw new HTTPException(403, { message: "contract_reference_forbidden" })
  }
  return [
    contract.execute({
      contract: reference,
      counterpartyId: reference.counterparty_id,
      date: today,
    }),
  ]
}
