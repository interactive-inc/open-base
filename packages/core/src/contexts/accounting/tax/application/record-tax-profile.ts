import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TaxProfileRepository } from "@open-base/core/accounting/tax/infrastructure/repositories/tax-profile.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { TaxProfileEntity } from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import { TaxProfileChangeValue } from "@open-base/core/accounting/tax/domain/values/tax-profile-change.value"

type Deps = Readonly<{
  taxProfileRepository: TaxProfileRepository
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
  /** 取引先の登録情報のとき、取引先の名称と版が最新か。 */
  isCounterpartyCurrent: boolean
}>

/**
 * 消費税の登録情報の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 取引先の名称と版が最新かは、入口が読んだ答えで保存の前に確かめる。
 */
export class RecordTaxProfile {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new TaxProfileChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      subject: props.subject,
      taxable: props.taxable,
      registrations: props.registrations,
      confirmation: props.confirmation,
      invoice_rounding: props.invoice_rounding,
      status: props.status,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.taxProfileRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const profile = loaded.latest ? loaded.latest.change(command) : TaxProfileEntity.open(command)

    if (profile instanceof ApplicationError) {
      return profile
    }

    if (profile.checksCounterparty && !props.isCounterpartyCurrent) {
      return new ConflictError("tax_profile_counterparty_outdated")
    }

    return this.deps.taxProfileRepository.save(profile, props.key)
  }
}
