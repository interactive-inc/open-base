import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/commerce/contract"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ id: string; revision: number }>

/** 契約のその版が記録されているか。締結前の版も数え、契約の内容は返さない。 */
export class HasContractRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${contracts}
      WHERE ${contracts.recordId} = ${props.id} AND ${contracts.revision} = ${props.revision})`,
    )
  }
}
