import { ConflictError } from "@open-base/core/lib/errors"
import type { LeaveRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { LeaveEntity } from "@open-base/core/attendance/leave/domain/entities/leave.entity"
import { LeaveChangeValue } from "@open-base/core/attendance/leave/domain/values/leave-change.value"

type Deps = Readonly<{
  leaveRepository: LeaveRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  reason: string
  action: "correct" | "cancel" | "notify" | "reschedule" | "take"
  starts_at: string
  ends_at: string
  category: "other" | "annual" | "special"
  reference?: string | undefined
  key: string
  employeeId: string
  now: Date
  zone: string
}>

export class RecordLeave {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new LeaveChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      reason: props.reason,
      action: props.action,
      starts_at: props.starts_at,
      ends_at: props.ends_at,
      category: props.category,
      reference: props.reference,
    })

    const loaded = await this.deps.leaveRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("stale_leave_revision")
    }

    const leave = loaded.latest
      ? loaded.latest.change(command, { employeeId: props.employeeId, now: props.now })
      : LeaveEntity.open(command, { employeeId: props.employeeId, zone: props.zone })

    return leave
      ? this.deps.leaveRepository.save(leave, props.key)
      : new ConflictError("invalid_leave_transition")
  }
}
