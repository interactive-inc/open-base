import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import type { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { ContractEntity } from "@open-base/core/commerce/contract/domain/entities/contract.entity"

type Deps = Readonly<{
  contractRepository: ContractRepository
  isPartyActive: IsPartyActive
  isCustomerVersionCurrent: IsCustomerVersionCurrent
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  reference: string | null
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  counterparty_role: "customer" | "supplier" | "partner"
  kind:
    | "other"
    | "sale"
    | "contracting"
    | "quasi_mandate"
    | "dispatch"
    | "license"
    | "lease"
    | "nondisclosure"
    | "master"
  consumer: boolean
  formation: "electronic" | "paper"
  concluded_on: string
  starts_on: string
  ends_on: string | null
  renewal:
    | { type: "none" }
    | { type: "automatic"; term_months: number; notice_days: number }
    | { type: "negotiated"; notice_days: number }
  termination_notice_days: number | null
  pricing:
    | { method: "none" }
    | { method: "fixed"; currency: string; amount_minor: number }
    | {
        method: "recurring"
        currency: string
        amount_minor: number
        interval: "monthly" | "quarterly" | "yearly"
      }
    | { method: "unit"; currency: string; unit_minor: number; unit: string }
  pricing_note: string | null
  obligations: { party: "self" | "counterparty"; description: string; due_on: string | null }[]
  terms: string
  documents: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  status: "active" | "terminated" | "voided"
  termination: {
    notified_on: string
    terminated_on: string
    initiated_by: "self" | "counterparty" | "mutual"
  } | null
  change:
    | { type: "concluded" }
    | { type: "amended"; agreed_on: string; effective_on: string }
    | { type: "renewed"; decided_on: string }
    | { type: "corrected" }
    | { type: "terminated" }
    | { type: "voided" }
  reason: string
  key: string
  today: string
}>

/**
 * 契約の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 取引先は保存の前に確かめ、原本の添付は版の追記と同時に紐付ける。
 */
export class RecordContract {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, ["key", "today"])
    const loaded = await this.deps.contractRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      const stored = omitKeys(replay.snapshot, ["deadline_on"])

      return sameJson(stored, change)
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const contract = ContractEntity.change(latest, change)

    if (contract instanceof ApplicationError) {
      return contract
    }

    if (
      contract.counterpartyCheck === "active" &&
      !(await this.deps.isPartyActive.execute({
        id: contract.counterpartyId,
        role: contract.counterpartyRole,
        date: props.today,
      }))
    ) {
      return new ConflictError("contract_counterparty_inactive")
    }

    if (
      contract.counterpartyCheck !== "none" &&
      !(await this.deps.isCustomerVersionCurrent.execute({
        id: contract.counterpartyId,
        revision: contract.counterpartyRevision,
        name: contract.counterpartyName,
      }))
    ) {
      return new ConflictError("contract_counterparty_outdated")
    }

    return this.deps.contractRepository.save(contract, props.key)
  }
}
