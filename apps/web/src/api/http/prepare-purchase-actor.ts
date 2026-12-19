import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { openSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { prepareSystemCaseReadGuard } from "@open-base/core/system/workflow/interface/operations/prepare-system-case-read-guard"
import type { PurchaseEntity } from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import { requireActiveContract } from "@open-base/core/commerce/contract/interface/queries/require-active-contract"
import { requireActiveParty } from "@open-base/core/party/counterparty/interface/queries/require-active-party"
import { requireCustomerVersion } from "@open-base/core/party/counterparty/interface/queries/require-customer-version"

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
    const unavailable = () => new HTTPException(503, { message: "purchase_approval_unavailable" })
    const invalid = () => new HTTPException(409, { message: "purchase_approval_invalid" })
    if (!procedure) throw unavailable()
    const { db, accountId, now } = actor
    const env = { DB: db }
    const query = openSystemProposals({ env, visibleCompletionOperationKeys: [null] })
    const initial = await query.findByNumber(number)
    if (initial instanceof Error) throw unavailable()
    if (!initial) throw invalid()
    const guard = await prepareSystemCaseReadGuard(
      { env },
      { caseId: initial.caseId, accountId, at: now },
    )
    if (guard instanceof Error) throw unavailable()
    const proposal = await query.findByNumber(number)
    if (proposal instanceof Error) throw unavailable()
    if (!proposal || proposal.caseId !== initial.caseId || proposal.number !== number)
      throw invalid()
    const decisions = await query.listAttestations(proposal.caseId)
    if (decisions instanceof Error) throw unavailable()
    const approval = ApprovedSubmission.verify({
      proposal,
      decisions,
      author,
      submittedAt,
      procedure,
    })
    if (!approval) throw invalid()
    return { approval, guard: guard(now) }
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
