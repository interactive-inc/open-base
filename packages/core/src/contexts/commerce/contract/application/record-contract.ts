import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { ContractEntity } from "@open-base/core/commerce/contract/domain/entities/contract.entity"

type Deps = Readonly<{
  prepareReferences: (contract: ContractEntity) => Promise<readonly WriteEffect[]>
  contractRepository: ContractRepository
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
}>

/**
 * 契約の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 取引先と原本の照合は合成側が準備し、版の追記と同じバッチで確かめる。
 */
export class RecordContract {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.contractRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay) {
      const stored = omitKeys(replay.snapshot, ["deadline_on"])
      return sameJson(stored, omitKeys(props, ["key"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }
    const contract = ContractEntity.change(latest, omitKeys(props, ["key"]))
    if (contract instanceof ApplicationError) return contract
    return this.deps.contractRepository.save(
      contract,
      props.key,
      await this.deps.prepareReferences(contract),
    )
  }
}
