import { ConflictError } from "@open-base/core/lib/errors"
import type { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { RecognitionEntity } from "@open-base/core/talent/recognition/domain/entities/recognition.entity"

type Deps = Readonly<{
  isActive: (id: string) => Promise<boolean>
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
}>

export class RecordRecognition {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.recognitionRepository.load(props.id, props.key)
    const original = loaded.original
    const replay = loaded.replay
    if (replay) {
      const stored = omitKeys(replay.snapshot, ["sender_id", "month"])
      return sameJson(stored, omitKeys(props, ["key", "sender", "now"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }
    const entity = RecognitionEntity.change(
      original,
      omitKeys(props, ["key", "sender", "now"]),
      props.sender,
      props.now,
    )
    if (!entity || (!original && !(await this.deps.isActive(props.recipient_id))))
      return new ConflictError("recognition_unavailable")
    return this.deps.recognitionRepository.save(entity, props.key)
  }
}
