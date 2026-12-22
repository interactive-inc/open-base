import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TaxProfileRepository } from "@open-base/core/accounting/tax/infrastructure/repositories/tax-profile.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { TaxProfileEntity } from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"

type Deps = Readonly<{
  taxProfileRepository: TaxProfileRepository
  isCustomerVersionCurrent: IsCustomerVersionCurrent
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  subject:
    | { type: "self" }
    | {
        type: "counterparty"
        counterparty_id: string
        counterparty_revision: number
        counterparty_name: string
      }
  taxable: "unknown" | "taxable" | "exempt"
  registrations: { number: string; effective_on: string; expires_on: string | null }[]
  confirmation: {
    checked_on: string
    source: "invoice" | "public_registry" | "declaration"
    note: string | null
  } | null
  invoice_rounding: "floor" | "ceil" | "half_up" | null
  status: "active" | "voided"
  change: { type: "registered" } | { type: "updated" } | { type: "corrected" } | { type: "voided" }
  reason: string
  key: string
}>

/**
 * 消費税の登録情報の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 取引先の名称と版が最新かは、保存の前に確かめる。
 */
export class RecordTaxProfile {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.taxProfileRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      const stored = omitKeys(replay.snapshot, ["subject_key"])

      return sameJson(stored, omitKeys(props, ["key"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const profile = TaxProfileEntity.change(latest, omitKeys(props, ["key"]))

    if (profile instanceof ApplicationError) {
      return profile
    }

    const subject = profile.subject

    if (profile.checksCounterparty && subject.type === "counterparty") {
      const isCounterpartyCurrent = await this.deps.isCustomerVersionCurrent.execute({
        id: subject.counterparty_id,
        revision: subject.counterparty_revision,
        name: subject.counterparty_name,
      })

      if (!isCounterpartyCurrent) {
        return new ConflictError("tax_profile_counterparty_outdated")
      }
    }

    return this.deps.taxProfileRepository.save(profile, props.key)
  }
}
