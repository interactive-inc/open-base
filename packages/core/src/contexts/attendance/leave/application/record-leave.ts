import { ConflictError } from "@open-base/core/lib/errors"
import type { LeaveRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { LeaveEntity } from "@open-base/core/attendance/leave/domain/entities/leave.entity"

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
    const loaded = await this.deps.leaveRepository.load(props.id, props.key)
    const previous = loaded.previous
    const replay = loaded.replay
    if (replay)
      return sameJson(
        replay.snapshot.command,
        omitKeys(props, ["key", "employeeId", "now", "zone"]),
      )
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((previous ? previous.expected_revision + 1 : 0) !== props.expected_revision)
      return new ConflictError("stale_leave_revision")
    const references: WriteEffect[] = []
    const entity = LeaveEntity.change(
      previous,
      omitKeys(props, ["key", "employeeId", "now", "zone"]),
      props.employeeId,
      props.now,
      props.zone,
    )
    return entity
      ? this.deps.leaveRepository.save(entity, props.key, references)
      : new ConflictError("invalid_leave_transition")
  }
}
