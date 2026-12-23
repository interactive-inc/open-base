import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import type { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { calendarDate, sameJson } from "@open-base/core/lib/utils"
import { WrittenConsentValue } from "@open-base/core/governance/resolution/domain/values/written-consent.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"

type Deps = Readonly<{
  consentsRepository: WrittenConsentRepository
  proposalsRepository: WrittenResolutionRepository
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
  now: Date
  /** 届いた日時を会社の暦日に直すタイムゾーン。 */
  timeZone: string | undefined
  /** 要求が人の本人から来たか。 */
  decidedByHuman: boolean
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
    const command = new WrittenConsentValue({
      id: props.id,
      expected_revision: props.expected_revision,
      written_resolution_id: props.written_resolution_id,
      proposal_revision: props.proposal_revision,
      target_id: props.target_id,
      kind: props.kind,
      declared_at: props.declared_at,
      form: props.form,
      document: props.document,
      note: props.note,
    })

    const timeZone = props.timeZone
    const loaded = await this.deps.consentsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.existing) {
      return new ConflictError("resolution_consent_exists")
    }

    if (!timeZone) {
      return new UnavailableError("company_time_zone_unavailable")
    }

    const results = await Promise.all([
      this.deps.proposalsRepository.readLatest(props.written_resolution_id),
      this.deps.consentsRepository.readFor(props.written_resolution_id),
    ])

    const proposal = results[0]
    const consents = results[1]

    const consent = WrittenConsentEntity.record(command, {
      now: props.now,
      dateOf: (instant) => calendarDate(instant, timeZone),
      decidedByHuman: props.decidedByHuman,
      proposal,
      consents,
    })

    if (consent instanceof ApplicationError) {
      return consent
    }

    return this.deps.consentsRepository.save(consent, props.key)
  }
}
