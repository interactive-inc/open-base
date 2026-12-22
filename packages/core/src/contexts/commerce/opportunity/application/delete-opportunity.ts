import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  opportunityRepository: OpportunityRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 営業活動、見積、受注、見込みの写しのどれかが商談を指しているか。指す側は上の業務なので、入口が読んで渡す。 */
  isReferenced: boolean
}>

/**
 * 商談を全ての版ごと消す。商談は危険度の低い記録なので、失注や取消の商談も誤って登録した商談も消せる。失注の理由などの
 * 任意の項目は版に残したまま消える。営業活動、見積、受注、見込みの写しが指す商談は消さず、指す側を先に消すまで断る。
 * 読んだ最新の版を前提にする。再送は無い商談として返す。
 */
export class DeleteOpportunity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })

    const latestRevision = await this.deps.opportunityRepository.latestRevision(command.id)

    if (latestRevision === null) {
      return new NotFoundError("opportunity_not_found")
    }

    if (latestRevision !== command.expected_revision) {
      return new ConflictError("opportunity_revision_conflict")
    }

    if (props.isReferenced) {
      return new ConflictError("opportunity_referenced")
    }

    const result = await this.deps.opportunityRepository.delete(command)

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("opportunity_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_revision_conflict") {
      return new ConflictError("opportunity_revision_conflict", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("opportunity_referenced", undefined, { cause: result })
    }

    return result
  }
}
