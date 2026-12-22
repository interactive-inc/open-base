import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TaxProfileRepository } from "@open-base/core/accounting/tax/infrastructure/repositories/tax-profile.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { TaxProfileEntity } from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"

type Deps = Readonly<{
  prepareReferences: (profile: TaxProfileEntity) => readonly WriteEffect[]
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
}>

/**
 * 消費税の登録情報の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 取引先の照合は合成側が準備し、版の追記と同じバッチで確かめる。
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
    if (profile instanceof ApplicationError) return profile
    return this.deps.taxProfileRepository.save(
      profile,
      props.key,
      this.deps.prepareReferences(profile),
    )
  }
}
