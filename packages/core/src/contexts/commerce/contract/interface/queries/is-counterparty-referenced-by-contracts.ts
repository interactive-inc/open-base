import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions } from "@open-base/core/database/schema/commerce/contract/contracts"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 契約のどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByContracts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${contractCatalogRevisions}
      WHERE json_extract(${contractCatalogRevisions.snapshotJson}, '$.counterparty_id') = ${props.counterpartyId})`,
    )
  }
}
