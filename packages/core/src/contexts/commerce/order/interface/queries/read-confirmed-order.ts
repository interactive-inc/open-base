import { orderSnapshotSchema } from "@/contexts/commerce/order/domain/entities/order.entity"

export async function readConfirmedOrder(db: D1Database, id: string, lineNumber: number) {
  const row = await db
    .prepare("SELECT snapshot_json FROM order_catalog_revisions WHERE record_id=? AND revision=1")
    .bind(id)
    .first<string>("snapshot_json")
  if (!row) return null
  const order = orderSnapshotSchema.parse(JSON.parse(row))
  if (order.status !== "confirmed") return null
  const guard = db
    .prepare(`
 SELECT CASE WHEN (SELECT max(revision) FROM order_catalog_revisions WHERE record_id=?)=1 THEN 1 ELSE json_extract('', '$') END AS ok
 `)
    .bind(id)
  const line = order.agreement.lines[lineNumber - 1]
  return line
    ? {
        customerId: order.agreement.customer_id,
        offeringId: line.offering_id,
        quantity: line.quantity,
        guard,
      }
    : null
}
