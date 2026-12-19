import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { ScheduleEntity } from "@open-base/core/attendance/schedule/domain/entities/schedule.entity"
import {
  scheduleCommandSchema,
  type ScheduleCommand,
} from "@open-base/core/attendance/schedule/domain/schedule-command"
import type { ScheduleRepository } from "@open-base/core/attendance/schedule/infrastructure/repositories/schedule.repository"

export async function saveSchedule(
  repository: ScheduleRepository,
  input: ScheduleCommand,
  key: string,
  employeeId: string,
  now: Date,
  zone: string,
  authorize: (
    number: number,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>,
) {
  const command = scheduleCommandSchema.parse(input)
  const { previous, replay, recordedAt } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot.command) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((previous ? previous.expected_revision + 1 : 0) !== command.expected_revision)
    return "stale_schedule_revision"
  const authorization =
    command.action === "apply" &&
    previous?.approval_payload &&
    recordedAt &&
    command.application_number
      ? await authorize(command.application_number, recordedAt)
      : null
  const entity = ScheduleEntity.change(
    previous,
    command,
    employeeId,
    now,
    zone,
    authorization?.approval,
  )
  return entity
    ? repository.save(entity, key, authorization ? [authorization.guard] : [])
    : "invalid_schedule_transition"
}
