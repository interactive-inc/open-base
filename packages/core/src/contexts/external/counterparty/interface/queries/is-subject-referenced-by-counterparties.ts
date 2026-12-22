import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ type: "organization" | "person"; id: string }>

/** 社外の組織か人物を、取引先のどれかの版が主体として指しているか。 */
export class IsSubjectReferencedByCounterparties {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${counterparties}
      WHERE json_extract(${counterparties.snapshotJson}, '$.subject.type') = ${props.type}
        AND json_extract(${counterparties.snapshotJson}, '$.subject.id') = ${props.id})`,
    )
  }
}
