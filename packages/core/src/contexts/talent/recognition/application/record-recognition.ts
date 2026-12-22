import { ConflictError } from "@open-base/core/lib/errors"
import type { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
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
    const change = omitKeys(props, ["key", "sender", "now", "isRecipientActive"])
    const loaded = await this.deps.recognitionRepository.load(props.id, props.key)
    const original = loaded.original
    const replay = loaded.replay

    if (replay) {
      const stored = omitKeys(replay.snapshot, ["sender_id", "month"])

      return sameJson(stored, change)
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const entity = RecognitionEntity.change(original, change, props.sender, props.now)

    if (!entity) {
      return new ConflictError("invalid_recognition_transition")
    }

    if (!original && !props.isRecipientActive) {
      return new ConflictError("recognition_recipient_inactive")
    }

    return this.deps.recognitionRepository.save(entity, props.key)
  }
}
