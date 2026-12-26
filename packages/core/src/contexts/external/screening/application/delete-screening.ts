import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ScreeningRepository } from "@open-base/core/external/screening/infrastructure/repositories/screening.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  screeningRepository: ScreeningRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** ファイルが付いているか。付ける側は別の業務なので、入口が読んで渡す。 */
  isReferenced: boolean
}>

/**
 * 結果の付いていない依頼を、全ての版ごと消す。結果を一度でも付けた記録は、確かめたことの証拠として残すため消さない。ファイルが
 * 付いた記録も消さない。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い記録として返す。
 */
export class DeleteScreening {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const target = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })

    if (await this.deps.screeningRepository.hasResult(target.id)) {
      return new ConflictError("screening_result_retained")
    }

    if (props.isReferenced) {
      return new ConflictError("screening_referenced")
    }

    const result = await this.deps.screeningRepository.delete(target)

    if (result instanceof NotFoundError) {
      return new NotFoundError("screening_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("screening_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
