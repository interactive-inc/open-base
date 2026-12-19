import { RecognitionEntity } from "@open-base/core/talent/recognition/domain/entities/recognition.entity"
import {
  recognitionCommandSchema,
  type RecognitionCommand,
} from "@open-base/core/talent/recognition/domain/recognition-command"
import type { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"

export async function saveRecognition(
  repository: RecognitionRepository,
  input: RecognitionCommand,
  key: string,
  sender: string,
  now: Date,
  isActive: (id: string) => Promise<boolean>,
) {
  const command = recognitionCommandSchema.parse(input)
  const { original, replay } = await repository.load(command.id, key)
  if (replay) {
    const { sender_id: _sender, month: _month, ...stored } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const entity = RecognitionEntity.change(original, command, sender, now)
  if (!entity || (!original && !(await isActive(command.recipient_id))))
    return "recognition_unavailable"
  return repository.save(entity, key)
}
