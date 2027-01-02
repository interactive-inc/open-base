import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ScheduleRepository } from "@open-base/core/attendance/schedule/infrastructure/repositories/schedule.repository"
import { ScheduleChangeValue } from "@open-base/core/attendance/schedule/domain/values/schedule-change.value"

type Props = Readonly<{
  id: string
  key: string
  expected_revision: number
  reason: string
  action: "cancel" | "apply" | "plan" | "overtime"
  starts_at: string
  ends_at: string
  now: Date
}>

/** 本人の予定に限り、保存せずに承認を取るための本文を返す。 */
export class ReadScheduleCorrection {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const repository = new ScheduleRepository(this.c)
    const loaded = await repository.load(props.id, props.key)

    if (!loaded.latest || loaded.latest.revision !== props.expected_revision) {
      return new ConflictError("stale_schedule_revision")
    }

    const command = new ScheduleChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      reason: props.reason,
      action: props.action,
      starts_at: props.starts_at,
      ends_at: props.ends_at,
    })

    const payload = loaded.latest.correctionPayload(command, props.now)

    if (!payload) {
      return new ConflictError("invalid_schedule_transition")
    }

    return { preview_correction: true, approval_payload: payload }
  }
}
