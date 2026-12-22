import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { ScheduleRepository } from "@open-base/core/attendance/schedule/infrastructure/repositories/schedule.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { ScheduleEntity } from "@open-base/core/attendance/schedule/domain/entities/schedule.entity"

type Deps = Readonly<{
  approval: VerifyApprovedSubmission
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
  accountId: string
  procedure: string | undefined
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
    const change = omitKeys(props, ["key", "accountId", "procedure", "employeeId", "now", "zone"])

    const loaded = await this.deps.scheduleRepository.load(props.id, props.key)
    const previous = loaded.previous
    const replay = loaded.replay
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(replay.snapshot.command, change)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((previous ? previous.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("stale_schedule_revision")
    }

    const authorization =
      props.action === "apply" &&
      previous?.approval_payload &&
      recordedAt &&
      props.application_number
        ? await this.deps.approval.execute({
            number: props.application_number,
            author: props.accountId,
            submittedAt: recordedAt,
            procedure: props.procedure,
            accountId: props.accountId,
            at: props.now,
          })
        : null

    if (authorization instanceof UnavailableError) {
      return new UnavailableError("attendance_approval_unavailable", undefined, {
        cause: authorization,
      })
    }

    if (authorization instanceof ApplicationError) {
      return new ConflictError("attendance_approval_invalid", undefined, { cause: authorization })
    }

    const entity = ScheduleEntity.change(
      previous,
      change,
      props.employeeId,
      props.now,
      props.zone,
      authorization?.approval,
    )

    return entity
      ? this.deps.scheduleRepository.save(entity, props.key)
      : new ConflictError("invalid_schedule_transition")
  }
}
