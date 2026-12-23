import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RecognitionChangeValue } from "@open-base/core/talent/recognition/domain/values/recognition-change.value"
import { RecognitionEntity } from "@open-base/core/talent/recognition/domain/entities/recognition.entity"

type Deps = Readonly<{
  recognitionRepository: RecognitionRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  recipient_id: string
  points: number
  message: string
  status: "cancelled" | "given"
  reason?: string | undefined
  key: string
  sender: string
  now: Date
  /** 受け取る人が在籍しているか。 */
  isRecipientActive: boolean
}>

export class RecordRecognition {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RecognitionChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      recipient_id: props.recipient_id,
      points: props.points,
      message: props.message,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.recognitionRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const recognition = loaded.original
      ? loaded.original.cancel(command, props.sender)
      : RecognitionEntity.give(command, props.sender, props.now)

    if (recognition instanceof ApplicationError) {
      return recognition
    }

    if (!loaded.original && !props.isRecipientActive) {
      return new ConflictError("recognition_recipient_inactive")
    }

    return this.deps.recognitionRepository.save(recognition, props.key)
  }
}
