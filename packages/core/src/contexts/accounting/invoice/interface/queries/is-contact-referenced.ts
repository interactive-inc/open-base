import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { invoiceRevisions as invoices } from "@open-base/core/database/schema/accounting/invoice/invoices"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  contactId: string
}>

/** 請求書のどれかの版が連絡先を宛先にしているか。 */
export class IsContactReferenced {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${invoices}
      WHERE json_extract(${invoices.snapshotJson}, '$.contact.id') = ${props.contactId})`,
    )
  }
}
