import type { Context } from "@open-base/core/lib/database/execution-context"
import { InventoryAvailabilityAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-availability.adapter"

type Props = Readonly<{
  today: string
  item_id?: string
  location_id?: string
  lot_number?: string
  serial_number?: string
  offset: number
  limit: number
}>

export class ReadInventoryAvailability {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await new InventoryAvailabilityAdapter(this.c).execute(props)
    const disclosed = new Map(rows.map((row) => [row.item_id, row.item_revision]))

    await this.c.var.revisions.access.disclose(
      "inventory_item",
      [...disclosed].map((entry) => ({ id: entry[0], revision: entry[1] })),
    )

    return rows.map((row) => ({
      item_id: row.item_id,
      item_revision: row.item_revision,
      location_id: row.location_id,
      lot_number: row.lot_number,
      serial_number: row.serial_number,
      expires_on: row.expires_on,
      unit: row.unit,
      quantity: row.quantity,
      reserved: row.reserved,
      available: row.availableOn(props.today),
    }))
  }
}
