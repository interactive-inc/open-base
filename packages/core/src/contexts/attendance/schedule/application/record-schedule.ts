import { ConflictError } from "@open-base/core/lib/errors"
import type { ScheduleRepository } from "@open-base/core/attendance/schedule/infrastructure/repositories/schedule.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { ScheduleEntity } from "@open-base/core/attendance/schedule/domain/entities/schedule.entity"

type Deps = Readonly<{
  authorize: (
    number: number,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: WriteEffect }>
  scheduleRepository: ScheduleRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  reason: string
  action: "cancel" | "apply" | "plan" | "overtime"
  starts_at: string
  ends_at: string
  application_number?: number | undefined
  key: string
  employeeId: string
  now: Date
  zone: string
}>

export class RecordSchedule {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.scheduleRepository.load(props.id, props.key)
    const previous = loaded.previous
    const replay = loaded.replay
    const recordedAt = loaded.recordedAt
    if (replay)
      return sameJson(
        replay.snapshot.command,
        omitKeys(props, ["key", "employeeId", "now", "zone"]),
      )
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((previous ? previous.expected_revision + 1 : 0) !== props.expected_revision)
      return new ConflictError("stale_schedule_revision")
    const authorization =
      props.action === "apply" &&
      previous?.approval_payload &&
      recordedAt &&
      props.application_number
        ? await this.deps.authorize(props.application_number, recordedAt)
        : null
    const entity = ScheduleEntity.change(
      previous,
      omitKeys(props, ["key", "employeeId", "now", "zone"]),
      props.employeeId,
      props.now,
      props.zone,
      authorization?.approval,
    )
    return entity
      ? this.deps.scheduleRepository.save(
          entity,
          props.key,
          authorization ? [authorization.guard] : [],
        )
      : new ConflictError("invalid_schedule_transition")
  }
}
