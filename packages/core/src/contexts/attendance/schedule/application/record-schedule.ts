import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { ScheduleRepository } from "@open-base/core/attendance/schedule/infrastructure/repositories/schedule.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { ScheduleEntity } from "@open-base/core/attendance/schedule/domain/entities/schedule.entity"
import { ScheduleChangeValue } from "@open-base/core/attendance/schedule/domain/values/schedule-change.value"

type Deps = Readonly<{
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
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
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
    const command = new ScheduleChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      reason: props.reason,
      action: props.action,
      starts_at: props.starts_at,
      ends_at: props.ends_at,
      application_number: props.application_number,
    })

    const loaded = await this.deps.scheduleRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("stale_schedule_revision")
    }

    const correction = loaded.latest?.correctionPayload(command, props.now)

    if (correction && !props.application_number) {
      return new ConflictError("schedule_correction_approval_required")
    }

    const approval =
      (correction || (props.action === "apply" && loaded.latest?.approvalPayload)) &&
      loaded.recordedAt &&
      props.application_number
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author: props.accountId,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("attendance_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("attendance_approval_invalid", undefined, { cause: approval })
    }

    const schedule = loaded.latest
      ? loaded.latest.change(command, {
          employeeId: props.employeeId,
          now: props.now,
          approval,
        })
      : ScheduleEntity.open(command, {
          employeeId: props.employeeId,
          now: props.now,
          zone: props.zone,
        })

    return schedule
      ? this.deps.scheduleRepository.save(schedule, props.key)
      : new ConflictError("invalid_schedule_transition")
  }
}
