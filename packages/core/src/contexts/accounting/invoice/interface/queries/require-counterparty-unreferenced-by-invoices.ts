import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  invoicePaymentRevisions as payments,
  invoiceRevisions as invoices,
} from "@open-base/core/database/schema/accounting/invoice/invoices"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  counterpartyId: string
}>

/**
 * 取引先を消すときに、削除と同じバッチで請求書と入金の参照を検査する。請求書と入金のどの版も取引先を指していなければ
 * 通し、一つでも指していれば全体を取り消す。交付と入金の消し込みは版から作るので、版だけを見る。
 */
export class RequireCounterpartyUnreferencedByInvoices {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${invoices}
      WHERE json_extract(${invoices.snapshotJson}, '$.counterparty.id') = ${props.counterpartyId})
    AND NOT EXISTS (SELECT 1 FROM ${payments}
      WHERE json_extract(${payments.snapshotJson}, '$.counterparty.id') = ${props.counterpartyId})`,
    )
  }
}
