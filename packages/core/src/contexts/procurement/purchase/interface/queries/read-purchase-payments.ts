import type { Context } from "@open-base/core/lib/database/execution-context"
import { purchaseCatalogRevisions } from "@open-base/core/database/schema/procurement/purchase"
import { sql } from "drizzle-orm"
import { z } from "zod"

type Props = Readonly<{ ids: readonly string[] }>

const part = z.object({
  paid_on: z.iso.date(),
  amount_minor: z.number().int().nonnegative(),
  method: z.string(),
})

const purchase = z.object({
  record_id: z.uuid(),
  revision: z.number().int().positive(),
  counterparty_id: z.uuid(),
  currency: z.string(),
  total_minor: z.number().int().nonnegative(),
  status: z.enum(["requested", "ordered", "received", "redo", "accepted", "cancelled"]),
  notice: z.object({ payment_due_on: z.iso.date().nullable() }).nullable(),
  payment_limit_on: z.iso.date().nullable(),
  payment: part.extend({ parts: z.array(part).optional() }).nullable(),
})

/** 支払依頼から指した発注の現在の額、期日と支払の実績を一括で読み、識別子と版を閲覧の監査に残す。 */
export class ReadPurchasePayments {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (props.ids.length === 0) {
      return []
    }

    const rows = await this.c.var.revisions.read(
      { table: purchaseCatalogRevisions, target: "purchase", predicate: () => sql`0` },
      { ids: props.ids, limit: props.ids.length, offset: 0, history: false },
    )

    return rows.map((row) => {
      const record = purchase.parse(row)

      return {
        id: record.record_id,
        revision: record.revision,
        counterparty_id: record.counterparty_id,
        currency: record.currency,
        total_minor: record.total_minor,
        status: record.status,
        due_on: record.notice?.payment_due_on ?? record.payment_limit_on,
        single_payment: record.payment !== null && !record.payment.parts,
        payments: record.payment?.parts ?? (record.payment ? [record.payment] : []),
      }
    })
  }
}
