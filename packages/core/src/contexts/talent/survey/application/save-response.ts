import { ResponseEntity } from "@open-base/core/talent/survey/domain/entities/response.entity"
import {
  responseCommandSchema,
  type ResponseCommand,
} from "@open-base/core/talent/survey/domain/response-command"
import type { ResponseRepository } from "@open-base/core/talent/survey/infrastructure/repositories/response.repository"

export async function saveResponse(
  repository: ResponseRepository,
  input: ResponseCommand,
  key: string,
  employeeId: string,
) {
  const command = responseCommandSchema.parse(input)
  const { previous, replay } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot.command) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((previous ? previous.expected_revision + 1 : 0) !== command.expected_revision)
    return "stale_response_revision"
  const references: D1PreparedStatement[] = []
  const entity = ResponseEntity.change(previous, command, employeeId)
  return entity ? repository.save(entity, key, references) : "invalid_response_transition"
}
