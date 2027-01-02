import { UnprocessableError, ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { MeetingRepository } from "@open-base/core/talent/meeting/infrastructure/repositories/meeting.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { MeetingChangeValue } from "@open-base/core/talent/meeting/domain/values/meeting-change.value"
import { MeetingEntity } from "@open-base/core/talent/meeting/domain/entities/meeting.entity"

type Deps = Readonly<{
  meetingRepository: MeetingRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  partner_id: string
  action: "record" | "cancel" | "amend" | "reschedule" | "schedule"
  starts_at: string
  ends_at: string
  notes: string | null
  follow_up: string | null
  reason?: string | undefined
  key: string
  employeeId: string
  now: Date
  /** 相手が在籍しているか。 */
  isPartnerActive: boolean
}>

export class RecordMeeting {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new MeetingChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      partner_id: props.partner_id,
      action: props.action,
      starts_at: props.starts_at,
      ends_at: props.ends_at,
      notes: props.notes,
      follow_up: props.follow_up,
      reason: props.reason,
    })

    const loaded = await this.deps.meetingRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!MeetingChangeValue.acceptsText(command)) {
      return new UnprocessableError("individual_number_detected")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("stale_meeting_revision")
    }

    const meeting = loaded.latest
      ? loaded.latest.change(command, props.employeeId, props.now)
      : MeetingEntity.open(command, props.employeeId, props.now)

    if (meeting instanceof ApplicationError) {
      return meeting
    }

    if (props.action !== "cancel" && !props.isPartnerActive) {
      return new ConflictError("participant_unavailable")
    }

    return this.deps.meetingRepository.save(meeting, props.key)
  }
}
