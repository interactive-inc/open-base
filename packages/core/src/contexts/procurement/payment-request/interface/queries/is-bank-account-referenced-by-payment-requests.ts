import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { paymentRequestRevisions as requests } from "@open-base/core/database/schema/procurement/payment-request"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ bankAccountId: string }>

/** 口座を、支払依頼のどれかの版が指しているか。番号は口座の台帳にだけあるので、消すと、どこへ払うと決めたのか読めなくなる。 */
export class IsBankAccountReferencedByPaymentRequests {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${requests} WHERE json_extract(${requests.snapshotJson}, '$.bank_account.id') = ${props.bankAccountId})`,
    )
  }
}
