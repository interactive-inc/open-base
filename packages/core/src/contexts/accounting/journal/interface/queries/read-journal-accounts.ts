import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { journalAccountRevisions } from "@open-base/core/database/schema/accounting/journal/journals"
import { toJournalAccountHead } from "@open-base/core/accounting/journal/interface/queries/utils"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  accountIds: readonly string[]
}>

export class ReadJournalAccounts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 科目の最新の版を読む文。識別子の一覧は一つのJSONの値で束縛する。 */
  statement(ids: readonly string[]) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT a.record_id AS id, a.revision AS revision, a.snapshot_json AS snapshot_json
      FROM ${journalAccountRevisions} a
      WHERE a.record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
        AND a.revision = (SELECT max(head.revision) FROM ${journalAccountRevisions} head WHERE head.record_id = a.record_id)
      ORDER BY a.record_id`,
    )
  }

  /** 指定の勘定科目の最新の版を返し、読んだ版を監査に残す。無い科目は返さない。 */
  async execute(props: Props) {
    const access = this.c.var.revisions.access

    const result = (
      await this.c.env.DB.batch<{ id: string; revision: number; snapshot_json: string }>([
        this.statement([...new Set(props.accountIds)]),
        ...access.guards,
      ])
    )[0]

    const accounts = (result?.results ?? []).map(toJournalAccountHead)

    await access.disclose(
      "journal_account",
      accounts.map((account) => ({ id: account.id, revision: account.revision })),
    )

    return accounts
  }
}
