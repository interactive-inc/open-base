import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  affiliationsRepository: AffiliationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 連絡先のどれかの版が、この所属を指しているか。上の業務のことなので、入口が確かめて渡す。 */
  isReferenced: boolean
}>

/**
 * 所属を全ての版ごと消す。所属は危険度の低い記録なので、終わった所属も取り消した所属も消せる。役割、メモ、連絡先が指す
 * 所属と、別の所属が異動先として指す所属は消さない。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い所属と
 * して返す。
 */
export class DeleteAffiliation {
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

    if (props.isReferenced) {
      return new ConflictError("affiliation_referenced")
    }

    const result = await this.deps.affiliationsRepository.delete(command)

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("affiliation_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("affiliation_revision_conflict", undefined, { cause: result })
    }

    return new ConflictError("affiliation_referenced", undefined, { cause: result })
  }
}
