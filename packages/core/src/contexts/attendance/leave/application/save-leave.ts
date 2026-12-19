import { LeaveEntity } from "@open-base/core/attendance/leave/domain/entities/leave.entity"
import {
  leaveCommandSchema,
  type LeaveCommand,
} from "@open-base/core/attendance/leave/domain/leave-command"
import type { LeaveRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave.repository"

export async function saveLeave(
  repository: LeaveRepository,
  input: LeaveCommand,
  key: string,
  employeeId: string,
  now: Date,
  zone: string,
) {
  const command = leaveCommandSchema.parse(input)
  const { previous, replay } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot.command) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((previous ? previous.expected_revision + 1 : 0) !== command.expected_revision)
    return "stale_leave_revision"
  const references: D1PreparedStatement[] = []
  const entity = LeaveEntity.change(previous, command, employeeId, now, zone)
  return entity ? repository.save(entity, key, references) : "invalid_leave_transition"
}
