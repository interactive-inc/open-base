import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { requestControls } from "@/lib/http/request-controls"
import type { PurchaseEntity } from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import { requireActiveContract } from "@open-base/core/commerce/contract/interface/queries/require-active-contract"
import { requireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"
import { requireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

/**
 * 購買の版を保存する主体。発注の承認はSystemの申請と判断で、取引先と契約は各台帳の公開操作で
 * 確かめ、どれも版の追記と同じバッチで照合する。
 */
export async function preparePurchaseActor(
  c: Context<HonoEnv>,
  permission: "purchase:read" | "purchase:write",
) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("purchase:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const procedure = c.env.PURCHASE_REQUEST_PROCEDURE
  const date = actor.now.toISOString().slice(0, 10)
  const authorize = async (number: number, author: string, submittedAt: string) => {
    const result = await verifyApprovedSubmission(
      { env: { DB: actor.db } },
      { procedure, number, author, submittedAt, accountId: actor.accountId, at: actor.now },
    )
    if (result === "approval_unavailable")
      throw new HTTPException(503, { message: "purchase_approval_unavailable" })
    if (result === "approval_invalid")
      throw new HTTPException(409, { message: "purchase_approval_invalid" })
    requestControls.mark(c, "approval")
    return result
  }
  const references = (purchase: PurchaseEntity) => {
    if (!purchase.checksReferences) return []
    const {
      counterparty_id: id,
      counterparty_revision,
      counterparty_name,
      contract,
    } = purchase.snapshot
    if (disabled.includes("counterparty") || !actor.permissionKeys.has("counterparty:read"))
      throw new HTTPException(403, { message: "counterparty_reference_forbidden" })
    const counterparty = [
      requireActiveParty(actor.db, id, "supplier", date),
      requireCustomerVersion(actor.db, id, counterparty_revision, counterparty_name),
    ]
    if (contract === null) return counterparty
    if (disabled.includes("contract") || !actor.permissionKeys.has("contract:read"))
      throw new HTTPException(403, { message: "contract_reference_forbidden" })
    return [...counterparty, requireActiveContract(actor.db, contract, id, date)]
  }
  return { ...actor, authorize, references }
}
