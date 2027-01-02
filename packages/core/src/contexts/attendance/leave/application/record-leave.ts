import type { LeaveGrantRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave-grant.repository"
import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import type { LeaveRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave.repository"
import { sameJson, omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { LeaveEntity } from "@open-base/core/attendance/leave/domain/entities/leave.entity"
import { LeaveChangeValue } from "@open-base/core/attendance/leave/domain/values/leave-change.value"

type Deps = Readonly<{
  leaveRepository: LeaveRepository
  grants?: LeaveGrantRepository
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
  deduction?: Readonly<{
    grant_id: string
    grant_revision: number
    unit: "day" | "hour"
    amount: number
  }>
  key: string
  employeeId: string
  retirement?: Readonly<{
    employment_id: string
    terminated_employment_id: string
    verified_on: string
  }>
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
    if (
      props.employeeId !== this.c.var.revisions.employeeId &&
      (!props.retirement ||
        !props.reference ||
        !["take", "correct", "cancel"].includes(props.action) ||
        props.expected_revision === 0 ||
        props.ends_at > props.now.toISOString())
    ) {
      return new ForbiddenError("leave_retired_employee_required")
    }

    const command = new LeaveChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      reason: props.reason,
      action: props.action,
      starts_at: props.starts_at,
      ends_at: props.ends_at,
      category: props.category,
      reference: props.reference,
      deduction: props.deduction,
      retirement: props.retirement,
    })

    const loaded = await this.deps.leaveRepository.load(props.id, props.key, props.employeeId)

    if (loaded.replay) {
      return sameJson(
        omitKeys(loaded.replay.version, ["retirement"]),
        omitKeys(command, ["retirement"]),
      )
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("stale_leave_revision")
    }

    if (
      props.retirement &&
      loaded.latest?.version.retirement &&
      props.retirement.employment_id !== loaded.latest.version.retirement.employment_id
    ) {
      return new ConflictError("leave_employment_changed")
    }

    const leave = loaded.latest
      ? loaded.latest.change(command, { employeeId: props.employeeId, now: props.now })
      : LeaveEntity.open(command, { employeeId: props.employeeId, zone: props.zone })

    if (!leave) {
      return new ConflictError("invalid_leave_transition")
    }

    if (!leave.version.deduction) {
      return this.deps.leaveRepository.save(leave, props.key)
    }

    const guard = await this.deps.grants?.prepareDeduction(leave)

    return guard
      ? this.deps.leaveRepository.save(leave, props.key, [guard])
      : new ConflictError("leave_grant_unavailable")
  }
}
