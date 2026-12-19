import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { ShiftEntity } from "@open-base/core/attendance/shift/domain/entities/shift.entity"
import {
  shiftCommandSchema,
  type ShiftCommand,
} from "@open-base/core/attendance/shift/domain/shift-command"
import type { ShiftRepository } from "@open-base/core/attendance/shift/infrastructure/repositories/shift.repository"

export async function saveShift(
  repository: ShiftRepository,
  input: ShiftCommand,
  key: string,
  employeeId: string,
  now: Date,
  zone: string,
  authorize: (
    number: number,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>,
) {
  const command = shiftCommandSchema.parse(input)
  const { previous, replay, recordedAt } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot.command) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((previous ? previous.expected_revision + 1 : 0) !== command.expected_revision)
    return "stale_shift_revision"
  const authorization =
    command.action === "apply" &&
    previous?.approval_payload &&
    recordedAt &&
    command.application_number
      ? await authorize(command.application_number, recordedAt)
      : null
  const entity = ShiftEntity.change(
    previous,
    command,
    employeeId,
    now,
    zone,
    authorization?.approval,
  )
  return entity
    ? repository.save(entity, key, authorization ? [authorization.guard] : [])
    : "invalid_shift_transition"
}
