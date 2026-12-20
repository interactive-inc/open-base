import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import type { TaxProfileEntity } from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import { requireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

/**
 * 消費税の主体。在籍と消費税の権限をSystemとCompanyで確かめる。取引先の登録情報は、取引先の台帳の
 * 公開操作で版と名称を版の追記と同じバッチで確かめ、取引先の機能と参照の権限が無ければ拒否する。
 */
export async function prepareTaxActor(c: Context<HonoEnv>, permission: "tax:read" | "tax:write") {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("tax:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const references = (profile: TaxProfileEntity) => {
    const { subject } = profile.snapshot
    if (!profile.checksCounterparty || subject.type !== "counterparty") return []
    if (disabled.includes("counterparty") || !actor.permissionKeys.has("counterparty:read"))
      throw new HTTPException(403, { message: "counterparty_reference_forbidden" })
    const { counterparty_id, counterparty_revision, counterparty_name } = subject
    return [
      requireCustomerVersion(actor.db, counterparty_id, counterparty_revision, counterparty_name),
    ]
  }
  return { ...actor, references }
}
