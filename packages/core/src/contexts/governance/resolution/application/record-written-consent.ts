import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import type { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"

type Deps = Readonly<{
  consentsRepository: WrittenConsentRepository
  proposalsRepository: WrittenResolutionRepository

  /** 合成側が用意する、今の時刻、届いた日時を会社の暦日に直す関数、要求の主体。 */

  now: Date
  dateOf: (instant: string) => string
  decidedByHuman: boolean
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  written_resolution_id: string
  proposal_revision: number
  target_id: string
  kind: "consent" | "objection"
  declared_at: string
  form: "electronic" | "paper"
  document: { attachment_id: string; sha256: string } | null
  note: string | null
  key: string
}>

/**
 * 決議の省略への意思表示を一件記録する。同じ冪等キーの再送は記録済みの意思表示を返し、内容が違えば拒否する。同じ識別子の
 * 記録は足さない。提案の最新の版と記録済みの意思表示を読み、対象者の同意か監査役の異議を一人に一つだけ残す。記録は人の
 * 本人に限る。一人一つと、全員の同意がそろった後に足さないことは、triggerも保存の時に確かめる。
 */
export class RecordWrittenConsent {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.consentsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if (existing) return new ConflictError("resolution_consent_exists")
    const results = await Promise.all([
      this.deps.proposalsRepository.readLatest(props.written_resolution_id),
      this.deps.consentsRepository.readFor(props.written_resolution_id),
    ])
    const proposal = results[0]
    const consents = results[1]
    const consent = WrittenConsentEntity.record(omitKeys(props, ["key"]), {
      now: this.deps.now,
      dateOf: this.deps.dateOf,
      decidedByHuman: this.deps.decidedByHuman,
      proposal,
      consents,
    })
    if (consent instanceof ApplicationError) return consent
    return this.deps.consentsRepository.save(consent, props.key)
  }
}
