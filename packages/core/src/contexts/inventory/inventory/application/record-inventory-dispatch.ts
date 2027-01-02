import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { InventoryAvailabilityAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-availability.adapter"
import type { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryDispatchRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-dispatch.repository"
import type { InventoryStocktakeRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-stocktake.repository"
import type { InventoryLocationRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-location.repository"
import type { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryDispatchEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-dispatch.entity"
import { InventoryMovementEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-movement.entity"
import { InventoryBookValue } from "@open-base/core/inventory/inventory/domain/values/inventory-book.value"

type Props = Readonly<{
  id: string
  expected_revision: number
  status: "reserved" | "instructed" | "shipped" | "released"
  stock: Readonly<{
    item_id: string
    location_id: string
    order_line?: number
    quantity: number
    unit: string
    lot_number?: string
    serial_number?: string
    expires_on?: string
  }>
  order_id: string | null
  movement_id: string | null
  reason: string
  key: string
  today: string
  isOrderConfirmed: boolean
}>

type Deps = Readonly<{
  inventoryDispatchRepository: InventoryDispatchRepository
  inventoryAvailabilityAdapter: InventoryAvailabilityAdapter
  inventoryItemRepository: InventoryItemRepository
  inventoryLocationRepository: InventoryLocationRepository
  inventoryStocktakeRepository: InventoryStocktakeRepository
  inventoryEntryAdapter: InventoryEntryAdapter
}>

export class RecordInventoryDispatch {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const dispatch = new InventoryDispatchEntity({
      id: props.id,
      expected_revision: props.expected_revision,
      status: props.status,
      stock: props.stock,
      order_id: props.order_id,
      movement_id: props.movement_id,
      reason: props.reason,
      effective_on: props.today,
    })

    const loaded = await this.deps.inventoryDispatchRepository.load(props.id, props.key)

    if (loaded.replay) {
      return this.replay(dispatch, loaded.replay)
    }

    if (props.order_id && props.status !== "released" && !props.isOrderConfirmed) {
      return new ConflictError("inventory_order_unavailable")
    }

    const balances =
      props.status === "released"
        ? []
        : await this.deps.inventoryAvailabilityAdapter.execute({
            today: props.today,
            item_id: props.stock.item_id,
            location_id: props.stock.location_id,
            lot_number: props.stock.lot_number ?? null,
            serial_number: props.stock.serial_number ?? null,
            offset: 0,
            limit: 1,
          })

    const refusal = dispatch.refusal(loaded.latest, balances[0] ?? null)

    if (refusal) {
      return this.retryOr(dispatch, props.key, refusal)
    }

    const issue = dispatch.issue()

    if (!issue) {
      return this.deps.inventoryDispatchRepository.save(dispatch, props.key, null)
    }

    const results = await Promise.all([
      this.deps.inventoryItemRepository.readVersions([props.stock.item_id]),
      this.deps.inventoryLocationRepository.readVersions([props.stock.location_id]),
      this.deps.inventoryStocktakeRepository.readAtLocations([props.stock.location_id]),
      this.deps.inventoryEntryAdapter.readLedger({
        item_id: props.stock.item_id,
        location_id: props.stock.location_id,
      }),
    ])

    const movement = InventoryMovementEntity.record(
      issue,
      new InventoryBookValue({
        today: props.today,
        items: results[0],
        locations: results[1],
        stocktakes: results[2],
        ledger: results[3],
      }),
    )

    if (movement instanceof ApplicationError) {
      return this.retryOr(dispatch, props.key, movement)
    }

    return this.deps.inventoryDispatchRepository.save(dispatch, props.key, movement)
  }

  /** 初回の版の照会後に同じ出荷が確定すると、残数や引当数は既に減っている。拒否の前に再送を確かめる。 */
  private async retryOr(dispatch: InventoryDispatchEntity, key: string, failure: ApplicationError) {
    const loaded = await this.deps.inventoryDispatchRepository.load(dispatch.id, key)

    return loaded.replay ? this.replay(dispatch, loaded.replay) : failure
  }

  private replay(dispatch: InventoryDispatchEntity, prior: InventoryDispatchEntity) {
    return prior.matches(dispatch)
      ? { id: prior.id, revision: prior.revision }
      : new ConflictError("idempotency_key_reused")
  }
}
