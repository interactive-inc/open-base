import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { SystemAttachmentEvidence } from "@open-base/core/system/attachment/interface/operations/system-attachment-evidence"
import type { ContractEntity } from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import { RequireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"
import { RequireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

/**
 * 契約の版を保存する主体。取引先は取引先の台帳の公開操作で、原本はSystemの添付で照合し、
 * どちらも版の追記と同じバッチで確かめる。
 */
export class ContractReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {}
  get disabled() {
    return resolveDisabledFeatureKeys({
      enabledOptInApps: this.c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: this.c.env.DISABLED_DEFAULT_APPS,
    })
  }
  get date() {
    return this.actor.now.toISOString().slice(0, 10)
  }
  readonly requireCounterparty = (contract: ContractEntity) => {
    const counterpartyCheck = contract.counterpartyCheck
    if (counterpartyCheck === "none") {
      return []
    }
    if (
      this.disabled.includes("counterparty") ||
      !this.actor.permissionKeys.has("counterparty:read")
    ) {
      throw new HTTPException(403, { message: "counterparty_reference_forbidden" })
    }
    const id = contract.counterpartyId
    return [
      ...(counterpartyCheck === "active"
        ? [
            new RequireActiveParty(this.c).execute({
              id,
              role: contract.counterpartyRole,
              date: this.date,
            }),
          ]
        : []),
      new RequireCustomerVersion(this.c).execute({
        id,
        revision: contract.counterpartyRevision,
        name: contract.counterpartyName,
      }),
    ]
  }
  readonly requireDocuments = async (contract: ContractEntity) => {
    if (!contract.addedDocuments.length) {
      return []
    }
    const attachmentEvidence = new SystemAttachmentEvidence(this.c)
    const prepared = await attachmentEvidence.prepare({
      attachmentIds: contract.addedDocuments.map((document) => document.attachment_id),
      ownerAccountId: this.actor.accountId,
      linkedAttachmentIds: new Set(),
      expected: contract.addedDocuments.map((document) => ({
        id: document.attachment_id,
        sha256: document.sha256,
        fileName: document.file_name,
        contentType: document.content_type,
        byteSize: document.byte_size,
      })),
      at: this.actor.now,
    })
    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable") {
        throw new HTTPException(503, { message: "contract_document_unavailable" })
      }
      throw new HTTPException(409, { message: "contract_document_invalid" })
    }
    return [...prepared.guards, ...prepared.effects]
  }
  readonly requireReferences = async (contract: ContractEntity) => [
    ...this.requireCounterparty(contract),
    ...(await this.requireDocuments(contract)),
  ]
}
