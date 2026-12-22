import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { journalEntryRevisions } from "@open-base/core/database/schema/accounting/journal/journals"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 仕訳のどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByJournals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${journalEntryRevisions}
      WHERE json_extract(${journalEntryRevisions.snapshotJson}, '$.counterparty.id') = ${props.counterpartyId})`,
    )
  }
}
