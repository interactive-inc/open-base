import { MeetingEntity } from "@open-base/core/talent/meeting/domain/entities/meeting.entity"
import {
  meetingCommandSchema,
  type MeetingCommand,
} from "@open-base/core/talent/meeting/domain/meeting-command"
import type { MeetingRepository } from "@open-base/core/talent/meeting/infrastructure/repositories/meeting.repository"

export async function saveMeeting(
  repository: MeetingRepository,
  input: MeetingCommand,
  key: string,
  employeeId: string,
  now: Date,
  active: (ids: string[]) => Promise<boolean>,
) {
  const command = meetingCommandSchema.parse(input)
  const { previous, replay } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot.command) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((previous ? previous.expected_revision + 1 : 0) !== command.expected_revision)
    return "stale_meeting_revision"
  const references: D1PreparedStatement[] = []
  const entity = MeetingEntity.change(previous, command, employeeId, now)
  if (entity && command.action !== "cancel" && !(await active([command.partner_id])))
    return "participant_unavailable"
  return entity ? repository.save(entity, key, references) : "invalid_meeting_transition"
}
