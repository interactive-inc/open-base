import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OfferingEntity } from "@open-base/core/catalog/offering/domain/entities/offering.entity"

type Deps = Readonly<{
  offeringRepository: OfferingRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  code: string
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
          amount_minor: number
          starts_on: string
          ends_on: string | null
        }[]
      }[]
    | undefined
  reason?: string | undefined
  key: string
}>

export class RecordOffering {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const previous = await this.deps.offeringRepository.load(props.id, props.expected_revision)

    if (!previous && props.expected_revision !== 0) {
      return new ConflictError("offering_revision_conflict")
    }

    const entity = OfferingEntity.change(previous, omitKeys(props, ["key"]))

    if (!entity) {
      return new ConflictError("invalid_offering_transition")
    }

    return this.deps.offeringRepository.save(entity, props.key, [])
  }
}
