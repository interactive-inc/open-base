import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import type { PriceListRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/price-list.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OfferingChangeValue } from "@open-base/core/catalog/offering/domain/values/offering-change.value"
import { OfferingEntity } from "@open-base/core/catalog/offering/domain/entities/offering.entity"

type Deps = Readonly<{
  offeringRepository: OfferingRepository
  priceListRepository: PriceListRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  /** 会社が付ける商品コード。付けないなら省く。 */
  code?: string | undefined
  description?: string | undefined
  type: "service" | "product"
  status: "active" | "inactive"
  available_from?: string | undefined
  available_through?: string | undefined
  plans?:
    | {
        id: string
        name: string
        prices: {
          currency: string
          /** 価格表。省くと標準価格になる。 */
          price_list_id?: string | undefined
          amount_minor: number
          starts_on: string
          ends_on: string | null
        }[]
      }[]
    | undefined
  reason?: string | undefined
  key: string
}>

/**
 * 商品・サービスの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。料金が指す価格表は記録が
 * あればよく、使わなくなった価格表の料金を残したまま、ほかの項目を直せる。
 */
export class RecordOffering {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new OfferingChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      code: props.code,
      description: props.description,
      type: props.type,
      status: props.status,
      available_from: props.available_from,
      available_through: props.available_through,
      plans: props.plans,
      reason: props.reason,
    })

    const loaded = await this.deps.offeringRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("offering_revision_conflict")
    }

    const offering = loaded.latest ? loaded.latest.change(command) : OfferingEntity.open(command)

    if (offering instanceof ApplicationError) {
      return offering
    }

    if (!(await this.deps.priceListRepository.areKnown(command.priceListIds))) {
      return new ConflictError("offering_price_list_unavailable")
    }

    return this.deps.offeringRepository.save(offering, props.key)
  }
}
