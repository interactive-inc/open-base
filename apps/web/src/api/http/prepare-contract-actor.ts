import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { prepareSystemAttachmentEvidence } from "@/lib/system/operations/prepare-system-attachment-evidence"
import type { ContractEntity } from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import { requireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"
import { requireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

/**
 * 契約の版を保存する主体。取引先は取引先の台帳の公開操作で、原本はSystemの添付で照合し、
 * どちらも版の追記と同じバッチで確かめる。
 */
export async function prepareContractActor(
  c: Context<HonoEnv>,
  permission: "contract:read" | "contract:write",
) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("contract:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const date = actor.now.toISOString().slice(0, 10)
  const requireCounterparty = (contract: ContractEntity) => {
    const { snapshot, counterpartyCheck } = contract
    if (counterpartyCheck === "none") return []
    if (disabled.includes("counterparty") || !actor.permissionKeys.has("counterparty:read"))
      throw new HTTPException(403, { message: "counterparty_reference_forbidden" })
    const id = snapshot.counterparty_id
    return [
      ...(counterpartyCheck === "active"
        ? [requireActiveParty(actor.db, id, snapshot.counterparty_role, date)]
        : []),
      requireCustomerVersion(
        actor.db,
        id,
        snapshot.counterparty_revision,
        snapshot.counterparty_name,
      ),
    ]
  }
  const requireDocuments = async (contract: ContractEntity) => {
    if (!contract.addedDocuments.length) return []
    const prepared = await prepareSystemAttachmentEvidence(
      { env: { DB: actor.db } },
      {
        attachmentIds: contract.addedDocuments.map((document) => document.attachment_id),
        ownerAccountId: actor.accountId,
        linkedAttachmentIds: new Set(),
        expected: contract.addedDocuments.map((document) => ({
          id: document.attachment_id,
          sha256: document.sha256,
          fileName: document.file_name,
          contentType: document.content_type,
          byteSize: document.byte_size,
        })),
        at: actor.now,
      },
    )
    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable")
        throw new HTTPException(503, { message: "contract_document_unavailable" })
      throw new HTTPException(409, { message: "contract_document_invalid" })
    }
    return [...prepared.guards, ...prepared.effects]
  }
  return {
    ...actor,
    requireReferences: async (contract: ContractEntity) => [
      ...requireCounterparty(contract),
      ...(await requireDocuments(contract)),
    ],
  }
}
