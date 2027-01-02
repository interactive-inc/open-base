import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  inventoryOrderClaims as claims,
  inventoryOrderLines as usage,
} from "@open-base/core/database/schema/inventory/inventory"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  order_id: string
  lines: readonly Readonly<{ offering_id: string; quantity: number }>[]
  guard: D1PreparedStatement
}>

/** 受注ごとの明細に対する引当と出庫を、取消の有無と同じ時点で数える。 */
export class ReadInventoryOrderLines {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const result = await this.c.env.DB.batch<{
      line_number: number | null
      unit: string
      issued: number
      reserved: number
      id: string
      revision: number
      kind: string
    }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT line_number,min(unit) AS unit,
   sum(CASE WHEN kind='issued' THEN quantity ELSE 0 END) AS issued,
   sum(CASE WHEN kind='reserved' THEN quantity ELSE 0 END) AS reserved
   FROM ${usage} WHERE order_id=${props.order_id} GROUP BY line_number`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT DISTINCT record_id AS id,revision,kind FROM ${claims} WHERE order_id=${props.order_id}`,
      ),
      props.guard,
      ...this.c.var.revisions.access.guards,
    ])

    const counts = new Map(result[0]!.results.map((row) => [row.line_number, row]))
    const access = this.c.var.revisions.access

    await access.disclose("order", [{ id: props.order_id, revision: 1 }])

    for (const kind of ["issued", "reserved"]) {
      const rows = result[1]!.results
        .filter((row) => row.kind === kind)
        .map((row) => ({ id: row.id, revision: row.revision }))

      for (let index = 0; index < rows.length; index += 500) {
        await access.disclose(
          kind === "issued" ? "inventory_movement" : "inventory_dispatch",
          rows.slice(index, index + 500),
        )
      }
    }

    return props.lines.map((line, index) => {
      const current = counts.get(index + 1)
      const issued = current?.issued ?? 0
      const reserved = current?.reserved ?? 0

      return {
        line_number: index + 1,
        offering_id: line.offering_id,
        ordered: line.quantity,
        unit: current?.unit ?? null,
        issued,
        reserved,
        remaining: counts.has(null) ? null : line.quantity - issued - reserved,
      }
    })
  }
}
