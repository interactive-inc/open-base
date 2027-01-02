import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WorkingTimeNoticeRepository } from "@open-base/core/attendance/shift/infrastructure/repositories/working-time-notice.repository"
import { WorkingTimeNoticeEntity } from "@open-base/core/attendance/shift/domain/entities/working-time-notice.entity"
import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson, omitKeys } from "@open-base/core/lib/utils"

type Deps = Readonly<{ notices: WorkingTimeNoticeRepository }>
type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  month: string
  shifts: ReadonlyArray<Readonly<{ id: string; revision: number }>>
  employee_notice: Readonly<{
    at: string
    evidence_id: string
    channel: "electronic" | "paper" | "in_person" | "other"
    outcome: "delivered" | "failed" | "unknown"
    health_excess_ms: number
  }> | null
  physician_provision: Readonly<{ at: string; evidence_id: string }> | null
  status: "recorded" | "voided"
  reason: "calculated" | "delivery" | "correction" | "cancelled"
  key: string
  today: string
  now: Date
  person: Readonly<{
    employee_revision: number
    person_id: string
    person_revision: number
    organization_revision: number
  }> | null
  actual: Readonly<{
    worked_ms: number
    calendar_days: number
    health_excess_ms: number
    health_over_80h: boolean
    shifts: ReadonlyArray<
      Readonly<{
        id: string
        revision: number
        status: string
        pending: string | null
        held: boolean
      }>
    >
  }> | null
}>

export class RecordWorkingTimeNotice {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.notices.load(props.id, props.key)
    const command = omitKeys(props, ["key", "today", "now", "actual", "person"])

    if (loaded.replay) {
      return sameJson(loaded.replay, { ...command, calculation: loaded.replay.calculation })
        ? { id: props.id, revision: props.expected_revision + 1 }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.current ? loaded.current.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    if (
      props.status !== "voided" &&
      (props.month >= props.today.slice(0, 7) ||
        !props.actual?.health_over_80h ||
        props.actual.shifts.some(
          (shift) => shift.status !== "closed" || shift.pending || shift.held,
        ) ||
        !sameJson(
          props.shifts,
          props.actual.shifts.map((shift) => ({ id: shift.id, revision: shift.revision })),
        ))
    ) {
      return new ConflictError("working_time_month_unavailable")
    }

    const calculation =
      loaded.current?.calculation ??
      (props.person && props.actual
        ? {
            ...props.person,
            calculated_at: props.now.toISOString(),
            worked_ms: props.actual.worked_ms,
            calendar_days: props.actual.calendar_days,
            health_excess_ms: props.actual.health_excess_ms,
            health_over_80h: props.actual.health_over_80h,
            rule: "calendar_month_40h_week_v1" as const,
          }
        : null)

    if (!calculation) {
      return new ConflictError("working_time_source_unavailable")
    }

    const record = new WorkingTimeNoticeEntity({ ...command, calculation })

    if (!record.follows(loaded.current, props.now.toISOString())) {
      return new ConflictError("invalid_working_time_notice_transition")
    }

    return this.deps.notices.save(record, props.key)
  }
}
