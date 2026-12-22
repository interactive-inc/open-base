import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"
import type { CommitteeMeetingRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee-meeting.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"

type Deps = Readonly<{
  committeesRepository: CommitteeRepository
  meetingsRepository: CommitteeMeetingRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  committee_id: string
  held_on: string
  recorded_on: string
  attendee_employee_ids: string[]
  opinions_and_measures: string
  important_matters: string | null
  minutes: { attachment_id: string; sha256: string } | null
  notice: { informed_on: string; method: "posting" | "document" | "electronic" } | null
  status: "voided" | "recorded"
  reason: string | null
  key: string
  context: Readonly<{ today: string }>
}>

/**
 * 委員会の開催の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。出席した人は読んだ
 * 委員会の版の委員に限り、読んだ委員会の版と開催の記録の版が保存の時にも最新であることを同じバッチで確かめる。
 */
export class RecordCommitteeMeeting {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.meetingsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "context"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((state?.revision ?? 0) !== props.expected_revision)
      return new ConflictError("catalog_write_conflict")
    const committee = await this.deps.committeesRepository.readState(props.committee_id)
    const meeting = CommitteeMeetingEntity.change(
      state?.meeting ?? null,
      omitKeys(props, ["key", "context"]),
      {
        today: props.context.today,
        committee: committee?.committee ?? null,
      },
    )
    if (meeting instanceof ApplicationError) return meeting
    const references: WriteEffect[] = []
    if (committee)
      references.push(
        this.deps.committeesRepository.requireRevision(props.committee_id, committee.revision),
      )
    if (state)
      references.push(this.deps.meetingsRepository.requireRevision(props.id, state.revision))
    return this.deps.meetingsRepository.save(meeting, props.key, references)
  }
}
