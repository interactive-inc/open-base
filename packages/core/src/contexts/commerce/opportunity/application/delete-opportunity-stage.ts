import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  opportunityStageRepository: OpportunityStageRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 商談の段階を全ての版ごと消す。商談のどれかの版が指す段階は消さない。過去の商談の段階が読めなくなるので、使わなくなった
 * 段階は消さずに `inactive` にする。読んだ最新の版を前提にする。再送は無い段階として返す。
 */
export class DeleteOpportunityStage {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.opportunityStageRepository.delete(new RevisionToDelete(props))

    if (result instanceof NotFoundError) {
      return new NotFoundError("opportunity_stage_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_record_referenced") {
      return new ConflictError("opportunity_stage_referenced", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("opportunity_stage_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
