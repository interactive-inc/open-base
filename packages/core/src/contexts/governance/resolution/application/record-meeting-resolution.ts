import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import type { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import type { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { MeetingResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/meeting-resolution.entity"

type Deps = Readonly<{
  meetingsRepository: MeetingRepository
  resolutionsRepository: MeetingResolutionRepository
  minutesRepository: MinutesRepository
}>

type Props = Readonly<{
  agenda_item_id: string
  meeting_id: string
  expected_revision: number
  result: "rejected" | "withdrawn" | "adopted" | "reported"
  votes: { for: number; against: number; abstained: number } | null
  special_interest_attendee_ids: string[]
  summary: string | null
  reason: string
  key: string
  decidedByHuman: boolean
}>

/**
 * 議題ごとの決議の結果の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。開催した会議の最新の
 * 版を読んで議題と結果の種類を確かめ、議事録が確定している間は記録しない。記録は人の本人に限る。会議の版と議事録の状態は
 * triggerも保存の時に確かめる。
 */
export class RecordMeetingResolution {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.resolutionsRepository.load(props.agenda_item_id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(
        MeetingResolutionEntity.commandOf(replay.snapshot),
        omitKeys(props, ["key", "decidedByHuman"]),
      )
        ? { id: props.agenda_item_id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const results = await Promise.all([
      this.deps.meetingsRepository.readLatest(props.meeting_id),
      this.deps.minutesRepository.readLatest(props.meeting_id),
    ])
    const meeting = results[0]
    const minutes = results[1]
    const resolution = MeetingResolutionEntity.change(
      latest,
      omitKeys(props, ["key", "decidedByHuman"]),
      {
        meeting,
        minutesConfirmed: minutes?.snapshot.status === "confirmed",
        decidedByHuman: props.decidedByHuman,
      },
    )
    if (resolution instanceof ApplicationError) return resolution
    return this.deps.resolutionsRepository.save(resolution, props.key)
  }
}
