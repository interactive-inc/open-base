import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import type { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import type { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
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
    const loaded = await this.deps.minutesRepository.load(props.meeting_id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(
        MinutesEntity.commandOf(replay.snapshot),
        omitKeys(props, ["key", "decidedByHuman"]),
      )
        ? { id: props.meeting_id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const results = await Promise.all([
      this.deps.meetingsRepository.readLatest(props.meeting_id),
      this.deps.resolutionsRepository.readLatestFor(props.meeting_id),
      props.status === "confirmed" ? this.deps.signaturesRepository.readFor(props.meeting_id) : [],
    ])
    const meeting = results[0]
    const resolutions = results[1]
    const signatures = results[2]
    const minutes = MinutesEntity.change(latest, omitKeys(props, ["key", "decidedByHuman"]), {
      meeting,
      resolutions: resolutions.map((resolution) => ({
        agenda_item_id: resolution.snapshot.agenda_item_id,
        revision: resolution.revision,
      })),
      signatures,
      decidedByHuman: props.decidedByHuman,
    })
    if (minutes instanceof ApplicationError) return minutes
    return this.deps.minutesRepository.save(minutes, props.key)
  }
}
