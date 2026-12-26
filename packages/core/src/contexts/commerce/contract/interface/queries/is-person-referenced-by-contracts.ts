import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions } from "@open-base/core/database/schema/commerce/contract"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  personId: string
}>

/** 社外の人物が、契約のどれかの版の相手の担当か。 */
export class IsPersonReferencedByContracts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${contractCatalogRevisions}
      WHERE json_extract(${contractCatalogRevisions.snapshotJson}, '$.counterparty_person_id') = ${props.personId})`,
    )
  }
}
