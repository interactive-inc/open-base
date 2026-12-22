import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { DevelopmentRepository } from "@open-base/core/talent/development/infrastructure/repositories/development.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  developmentRepository: DevelopmentRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 本人の技能、資格、研修の記録を全ての版ごと消す。育成の記録は危険度の低い記録なので、取り下げた記録も誤った記録も
 * 消せる。他の人の記録は無いものとして扱う。読んだ最新の版を前提にする。再送は無い記録として返す。
 */
export class DeleteDevelopment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.developmentRepository.delete(new RevisionToDelete(props))

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("development_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("stale_development_revision", undefined, { cause: result })
    }

    return result
  }
}
