import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  inventoryStockBalances as balances,
  inventoryLocationRevisions as locations,
  inventoryItemRevisions as items,
} from "@open-base/core/database/schema/inventory/inventory"
import { InventoryBalanceValue } from "@open-base/core/inventory/inventory/domain/values/inventory-balance.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  today: string
  item_id?: string
  location_id?: string
  lot_number?: string | null
  serial_number?: string | null
  offset: number
  limit: number
}>

/** 番号の指定なしは全件、null は番号のない在庫だけ。 */
export class InventoryAvailabilityAdapter {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const query = new QueryBuilder()
      .select({
        item_id: balances.itemId,
        item_revision:
          sql<number>`(SELECT max(${items.revision}) FROM ${items} WHERE ${items.recordId} = ${balances.itemId})`.as(
            "item_revision",
          ),
        location_id: balances.locationId,
        location_status: sql<
          string | null
        >`(SELECT json_extract(${locations.snapshotJson}, '$.status')
          FROM ${locations} WHERE ${locations.recordId} = ${balances.locationId}
          AND json_extract(${locations.snapshotJson}, '$.effective_on') <= ${props.today}
          ORDER BY ${locations.revision} DESC LIMIT 1)`.as("location_status"),
        lot_number: balances.lotNumber,
        serial_number: balances.serialNumber,
        expires_on: balances.expiresOn,
        unit: balances.unit,
        quantity: balances.quantity,
        reserved: balances.reserved,
      })
      .from(balances)
      .where(
        and(
          ne(balances.quantity, 0),
          props.item_id === undefined ? undefined : eq(balances.itemId, props.item_id),
          props.location_id === undefined ? undefined : eq(balances.locationId, props.location_id),
          props.lot_number === undefined
            ? undefined
            : props.lot_number === null
              ? isNull(balances.lotNumber)
              : eq(balances.lotNumber, props.lot_number),
          props.serial_number === undefined
            ? undefined
            : props.serial_number === null
              ? isNull(balances.serialNumber)
              : eq(balances.serialNumber, props.serial_number),
        ),
      )
      .orderBy(
        asc(balances.itemId),
        asc(balances.locationId),
        asc(balances.expiresOn),
        asc(balances.lotNumber),
        asc(balances.serialNumber),
      )
      .limit(props.limit)
      .offset(props.offset)

    const batch = await this.c.env.DB.batch<{
      item_id: string
      item_revision: number
      location_id: string
      location_status: string | null
      lot_number: string | null
      serial_number: string | null
      expires_on: string | null
      unit: string
      quantity: number
      reserved: number
    }>([toD1Statement(this.c.env.DB, query), ...this.c.var.revisions.access.guards])

    if (!batch[0]) {
      throw new Error("inventory_read_unavailable")
    }

    return batch[0].results.map((row) => new InventoryBalanceValue(row))
  }
}
