import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { ShiftRepository } from "@open-base/core/attendance/shift/infrastructure/repositories/shift.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/system/workflow/domain/values/submission-evidence.value"
import { ShiftEntity } from "@open-base/core/attendance/shift/domain/entities/shift.entity"

type Deps = Readonly<{
  shiftRepository: ShiftRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  reason: string
  action:
    | "void"
    | "correct"
    | "close"
    | "withdraw"
    | "clock_in"
    | "break_start"
    | "break_end"
    | "clock_out"
    | "apply"
  application_number?: number | undefined
  correction?:
    | { starts_at: string; ends_at: string; breaks: { start: string; end: string }[] }
    | undefined
  key: string
  accountId: string
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  employeeId: string
  now: Date
  zone: string
}>

export class RecordShift {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, [
      "key",
      "accountId",
      "procedure",
      "submission",
      "employeeId",
      "now",
      "zone",
    ])

    const loaded = await this.deps.shiftRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.snapshot.command, change)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.previous ? loaded.previous.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("stale_shift_revision")
    }

    const approval =
      props.action === "apply" &&
      loaded.previous?.approval_payload &&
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

    const entity = ShiftEntity.change(
      loaded.previous,
      change,
      props.employeeId,
      props.now,
      props.zone,
      approval,
    )

    return entity
      ? this.deps.shiftRepository.save(entity, props.key)
      : new ConflictError("invalid_shift_transition")
  }
}
