import { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{ dueThrough: string }>

const pageSize = 500

/**
 * 交付して取り消していない請求書のうち、指定した日までが支払期日で、残りが0でないものの期日と残り。払い過ぎは負になる。
 * 額は円で、読んだ請求書の識別子と版を監査に残す。
 */
export class ReadOutstandingInvoices {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const adapter = new InvoiceReceivableAdapter(this.c)
    const invoices: { due_on: string; outstanding_minor: number }[] = []

    for (let offset = 0; ; offset += pageSize) {
      const page = await adapter.list({ due_through: props.dueThrough, offset, limit: pageSize })

      invoices.push(
        ...page.map((row) => ({ due_on: row.due_on, outstanding_minor: row.outstanding_minor })),
      )

      if (page.length < pageSize) {
        return invoices
      }
    }
  }
}
