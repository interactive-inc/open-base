import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { inventoryDispatchRevisions as dispatches } from "@open-base/core/database/schema/inventory/inventory"
import { InventoryDispatchEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-dispatch.entity"
import type { InventoryMovementEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-movement.entity"
import { InventoryMovementRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-movement.repository"
import { and, sql } from "drizzle-orm"
import { z } from "zod"

const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  effective_on: z.string(),
  status: z.enum(["reserved", "instructed", "released", "shipped"]),
  stock: z.strictObject({
    item_id: z.string(),
    order_line: z.number().int().positive().optional(),
    location_id: z.string(),
    quantity: z.number(),
    unit: z.string(),
    lot_number: z.string().optional(),
    serial_number: z.string().optional(),
    expires_on: z.string().optional(),
  }),
  order_id: z.string().nullable(),
  movement_id: z.string().nullable(),
  reason: z.string(),
})
const storage = { table: dispatches, target: "inventory_dispatch" }

export class InventoryDispatchRepository {
  constructor(private readonly c: Context) {}

  list(
    query: Readonly<{
      id?: string
      item_id?: string
      location_id?: string
      order_id?: string
      status?: "reserved" | "instructed" | "shipped" | "released"
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const scope = and(
      query.item_id === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.stock.item_id') = ${query.item_id}`,
      query.location_id === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.stock.location_id') = ${query.location_id}`,
      query.order_id === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.order_id') = ${query.order_id}`,
      query.status === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`,
    )

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      { ...storage, predicate: () => sql`0`, scope },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(dispatches, { id, key, compare: "latest" })

    return {
      latest: loaded.current ? this.restore(loaded.current) : null,
      replay: loaded.replay ? this.restore(loaded.replay) : null,
    }
  }

  /** 出荷の版を足すと引当が外れる。その分を同じバッチ内の出庫だけに使う。 */
  async save(
    dispatch: InventoryDispatchEntity,
    key: string,
    movement: InventoryMovementEntity | null,
  ) {
    const saved = await this.c.var.revisions.save(storage, {
      command: rowSchema.parse(dispatch),
      same: (prior) => Promise.resolve(this.restore(prior).matches(dispatch)),
      key,
      after: movement ? new InventoryMovementRepository(this.c).prepare(movement, key) : [],
    })

    if (
      saved instanceof ConflictError &&
      saved.cause instanceof Error &&
      saved.cause.message.includes("catalog_revision_conflict:inventory_order_line_unavailable")
    ) {
      return new ConflictError("inventory_order_line_unavailable", undefined, { cause: saved })
    }

    return saved
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new InventoryDispatchEntity(rowSchema.parse(JSON.parse(row.snapshot_json)))
  }
}
