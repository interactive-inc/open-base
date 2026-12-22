import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  recognitionRepository: RecognitionRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 送った称賛を全ての版ごと消す。称賛は危険度の低い記録なので、取り消した称賛も、誤って送った称賛も消せる。消せるのは
 * 送った人だけで、他の人の称賛は無いものとして扱う。消した称賛の点はその月の上限に数えない。読んだ最新の版を前提にし、
 * 再送は無い称賛として返す。
 */
export class DeleteRecognition {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.recognitionRepository.delete(new RevisionToDelete(props))

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("recognition_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("stale_recognition_revision", undefined, { cause: result })
    }

    return result
  }
}
