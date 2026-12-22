import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { licenseRevisions } from "@open-base/core/database/schema/asset/license/licenses"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** ライセンスのどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByLicenses {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${licenseRevisions}
      WHERE json_extract(${licenseRevisions.snapshotJson}, '$.contract.counterparty_id') = ${props.counterpartyId})`,
    )
  }
}
