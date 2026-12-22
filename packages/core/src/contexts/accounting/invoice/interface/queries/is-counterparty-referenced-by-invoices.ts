import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  invoicePaymentRevisions as payments,
  invoiceRevisions as invoices,
} from "@open-base/core/database/schema/accounting/invoice/invoices"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 請求書か入金のどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByInvoices {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${invoices}
      WHERE json_extract(${invoices.snapshotJson}, '$.counterparty.id') = ${props.counterpartyId})
    OR EXISTS (SELECT 1 FROM ${payments}
      WHERE json_extract(${payments.snapshotJson}, '$.counterparty.id') = ${props.counterpartyId})`,
    )
  }
}
