import { ConflictError } from "@open-base/core/lib/errors"
import type { MeetingRepository } from "@open-base/core/talent/meeting/infrastructure/repositories/meeting.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { MeetingEntity } from "@open-base/core/talent/meeting/domain/entities/meeting.entity"

type Deps = Readonly<{
  active: (ids: string[]) => Promise<boolean>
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
}>

export class RecordMeeting {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.meetingRepository.load(props.id, props.key)
    const previous = loaded.previous
    const replay = loaded.replay
    if (replay)
      return sameJson(replay.snapshot.command, omitKeys(props, ["key", "employeeId", "now"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((previous ? previous.expected_revision + 1 : 0) !== props.expected_revision)
      return new ConflictError("stale_meeting_revision")
    const references: WriteEffect[] = []
    const entity = MeetingEntity.change(
      previous,
      omitKeys(props, ["key", "employeeId", "now"]),
      props.employeeId,
      props.now,
    )
    if (entity && props.action !== "cancel" && !(await this.deps.active([props.partner_id])))
      return new ConflictError("participant_unavailable")
    return entity
      ? this.deps.meetingRepository.save(entity, props.key, references)
      : new ConflictError("invalid_meeting_transition")
  }
}
