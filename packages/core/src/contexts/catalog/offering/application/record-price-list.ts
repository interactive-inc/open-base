import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PriceListRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/price-list.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PriceListEntity } from "@open-base/core/catalog/offering/domain/entities/price-list.entity"
import { PriceListChangeValue } from "@open-base/core/catalog/offering/domain/values/price-list-change.value"

type Deps = Readonly<{
  priceListRepository: PriceListRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  status: "active" | "inactive"
  reason?: string | undefined
  key: string
}>

/** 価格表の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export class RecordPriceList {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new PriceListChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.priceListRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const priceList = loaded.latest ? loaded.latest.change(command) : PriceListEntity.open(command)

    if (priceList instanceof ApplicationError) {
      return priceList
    }

    return this.deps.priceListRepository.save(priceList, props.key)
  }
}
