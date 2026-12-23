import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import type { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import type { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"
import { sameJson } from "@open-base/core/lib/utils"
import { MinutesChangeValue } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { MinutesEntity } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"

type Deps = Readonly<{
  minutesRepository: MinutesRepository
  meetingsRepository: MeetingRepository
  resolutionsRepository: MeetingResolutionRepository
  signaturesRepository: MinutesSignatureRepository
}>

type Props = Readonly<{
  meeting_id: string
  expected_revision: number
  status: "confirmed" | "draft"
  form: "electronic" | "paper"
  proceedings: string
  statements: string | null
  author_attendee_id: string | null
  notes: string | null
  original: { attachment_id: string; sha256: string } | null
  correction_reason: string | null
  key: string
  decidedByHuman: boolean
}>

/**
 * 議事録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。会議の最新の版、議題ごとの決議の
 * 最新の版、署名の記録を読み、下書きか確定か訂正かを確かめる。確定は人の本人に限る。確定の条件はtriggerも保存の時に
 * 確かめる。
 */
export class RecordMinutes {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new MinutesChangeValue({
      meeting_id: props.meeting_id,
      expected_revision: props.expected_revision,
      status: props.status,
      form: props.form,
      proceedings: props.proceedings,
      statements: props.statements,
      author_attendee_id: props.author_attendee_id,
      notes: props.notes,
      original: props.original,
      correction_reason: props.correction_reason,
    })

    const loaded = await this.deps.minutesRepository.load(props.meeting_id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const results = await Promise.all([
      this.deps.meetingsRepository.readLatest(props.meeting_id),
      this.deps.resolutionsRepository.readLatestFor(props.meeting_id),
      props.status === "confirmed" ? this.deps.signaturesRepository.readFor(props.meeting_id) : [],
    ])

    const context = {
      meeting: results[0],
      resolutions: results[1].map((resolution) => ({
        agenda_item_id: resolution.id,
        revision: resolution.revision,
      })),
      signatures: results[2],
      decidedByHuman: props.decidedByHuman,
    }

    const minutes = loaded.latest
      ? loaded.latest.change(command, context)
      : MinutesEntity.open(command, context)

    if (minutes instanceof ApplicationError) {
      return minutes
    }

    return this.deps.minutesRepository.save(minutes, props.key)
  }
}
