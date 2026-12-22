import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ResponseRepository } from "@open-base/core/talent/survey/infrastructure/repositories/response.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  responseRepository: ResponseRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 回答を全ての版ごと消す。回答は危険度の低い記録なので、撤回した回答も、締切の後の回答も消せる。消せるのは回答した本人
 * だけで、調査を作成した人と他の人には無い回答として扱う。読んだ最新の版を前提にする。再送は無い
 * 回答として返す。
 */
export class DeleteResponse {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.responseRepository.delete(new RevisionToDelete(props))

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("response_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("stale_response_revision", undefined, { cause: result })
    }

    return result
  }
}
