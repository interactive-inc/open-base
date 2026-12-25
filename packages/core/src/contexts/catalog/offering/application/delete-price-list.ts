import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PriceListRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/price-list.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  priceListRepository: PriceListRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 見積のどれかの版が価格表を指しているか。指す側は上の業務なので、入口が読んで渡す。 */
  isReferenced: boolean
}>

/**
 * 価格表を全ての版ごと消す。商品か見積のどれかの版が指す価格表は、どの価格表で約束したかが読めなくなるので消さず、
 * 使わなくなったら `inactive` にする。読んだ最新の版を前提にする。再送は無い価格表として返す。
 */
export class DeletePriceList {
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
      return new ConflictError("price_list_referenced")
    }

    const result = await this.deps.priceListRepository.delete(command)

    if (result instanceof NotFoundError) {
      return new NotFoundError("price_list_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_record_referenced") {
      return new ConflictError("price_list_referenced", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("price_list_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
