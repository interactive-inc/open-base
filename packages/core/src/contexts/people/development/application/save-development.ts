import { DevelopmentEntity } from "@/contexts/people/development/domain/entities/development.entity"
import {
  developmentCommandSchema,
  type DevelopmentCommand,
} from "@/contexts/people/development/domain/development-command"
import type { DevelopmentRepository } from "@/contexts/people/development/infrastructure/repositories/development.repository"

export async function saveDevelopment(
  repository: DevelopmentRepository,
  input: DevelopmentCommand,
  key: string,
  employeeId: string,
  today: string,
) {
  const command = developmentCommandSchema.parse(input)
  const { previous, replay } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot.command) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((previous ? previous.expected_revision + 1 : 0) !== command.expected_revision)
    return "stale_development_revision"
  const references: D1PreparedStatement[] = []
  const entity = DevelopmentEntity.change(previous, command, employeeId, today)
  return entity ? repository.save(entity, key, references) : "invalid_development_transition"
}
