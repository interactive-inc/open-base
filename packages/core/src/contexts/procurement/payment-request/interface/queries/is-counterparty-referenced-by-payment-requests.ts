import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { paymentRequestRevisions as requests } from "@open-base/core/database/schema/procurement/payment-request"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ counterpartyId: string }>

/** 取引先を、支払依頼のどれかの版が指しているか。前の版で指した相手も、払った根拠として後から読む。 */
export class IsCounterpartyReferencedByPaymentRequests {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${requests} WHERE json_extract(${requests.snapshotJson}, '$.payee.counterparty.id') = ${props.counterpartyId})`,
    )
  }
}
