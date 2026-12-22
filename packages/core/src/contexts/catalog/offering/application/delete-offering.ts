import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  offeringRepository: OfferingRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 在庫の品目、見積、受注、案件のどれかの版が商品を指しているか。指す側は上の業務なので、入口が読んで渡す。 */
  isReferenced: boolean
}>

/**
 * 商品・サービスを全ての版ごと消す。商品・サービスは危険度の低い記録なので、提供を終えた記録も誤って登録した記録も
 * 消せる。在庫の品目、見積、受注、案件のどれかの版が商品を指している間は消さない。読んだ最新の版を前提に
 * する。再送は無い記録として返す。
 */
export class DeleteOffering {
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

    const latestRevision = await this.deps.offeringRepository.latestRevision(command.id)

    if (latestRevision === null) {
      return new NotFoundError("offering_unavailable")
    }

    if (latestRevision !== command.expected_revision) {
      return new ConflictError("offering_revision_conflict")
    }

    if (props.isReferenced) {
      return new ConflictError("offering_referenced")
    }

    const result = await this.deps.offeringRepository.delete(command)

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("offering_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_revision_conflict") {
      return new ConflictError("offering_revision_conflict", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("offering_referenced", undefined, { cause: result })
    }

    return result
  }
}
