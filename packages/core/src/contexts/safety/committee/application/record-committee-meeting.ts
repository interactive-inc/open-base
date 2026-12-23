import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"
import type { CommitteeMeetingRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee-meeting.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import { CommitteeMeetingChangeValue } from "@open-base/core/safety/committee/domain/values/committee-meeting-change.value"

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
 * 委員会の版の委員に限る。解散していない委員会を指すことは、triggerも最初の版で確かめる。
 */
export class RecordCommitteeMeeting {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CommitteeMeetingChangeValue(omitKeys(props, ["key", "context"]))

    const loaded = await this.deps.meetingsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const committee = await this.deps.committeesRepository.readState(props.committee_id)

    const context = {
      today: props.context.today,
      committee,
    }

    const meeting = loaded.state
      ? loaded.state.change(command, context)
      : CommitteeMeetingEntity.open(command, context)

    if (meeting instanceof ApplicationError) {
      return meeting
    }

    return this.deps.meetingsRepository.save(meeting, props.key)
  }
}
