import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  assetRepository: AssetRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 予約か固定資産のどれかの版が指しているか、ファイルが付いているか。指す側は上の業務なので、入口が読んで渡す。 */
  isReferenced: boolean
  bookingGuard?: Parameters<AssetRepository["delete"]>[2]
  fixedAssetGuard?: Parameters<AssetRepository["delete"]>[1]
}>

/**
 * 備品か施設を、貸与、返却、修理、廃棄の記録を含めて全ての版ごと消す。備品と施設は危険度の低い記録なので、廃棄した
 * 記録も誤って登録した記録も消せる。予約か固定資産のどれかの版が指している間は消さない。読んだ最新の版を前提に
 * する。再送は無い記録として返す。消した管理番号は別の備品に使える。
 */
export class DeleteAsset {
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

    const latestRevision = await this.deps.assetRepository.latestRevision(command.id)

    if (latestRevision === null) {
      return new NotFoundError("asset_not_found")
    }

    if (latestRevision !== command.expected_revision) {
      return new ConflictError("asset_revision_conflict")
    }

    if (props.isReferenced) {
      return new ConflictError("asset_referenced")
    }

    const result = await this.deps.assetRepository.delete(
      command,
      props.fixedAssetGuard,
      props.bookingGuard,
    )

    if (result instanceof NotFoundError) {
      return new NotFoundError("asset_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_revision_conflict") {
      return new ConflictError("asset_revision_conflict", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("asset_referenced", undefined, { cause: result })
    }

    return result
  }
}
