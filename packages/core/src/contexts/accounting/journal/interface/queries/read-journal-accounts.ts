import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { journalAccountRevisions } from "@open-base/core/database/schema/accounting/journal"
import { z } from "zod"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  accountIds: readonly string[]
}>

export class ReadJournalAccounts {
  private static readonly rowSchema = z.object({
    id: z.string(),
    revision: z.number().int(),
    snapshot_json: z.string(),
  })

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

  /** `statement` の行を、他のcontextに渡す科目の最新の版にする。補助科目と有効期間は返さない。 */
  toHead(row: unknown) {
    return this.head(this.parse(row))
  }

  private parse(row: unknown) {
    const stored = ReadJournalAccounts.rowSchema.parse(row)

    return {
      id: stored.id,
      revision: stored.revision,
      account: new AccountChangeValue(JSON.parse(stored.snapshot_json)),
    }
  }

  private head(row: { id: string; revision: number; account: AccountChangeValue }) {
    return {
      id: row.id,
      revision: row.revision,
      code: row.account.code,
      name: row.account.name,
      normal_side: row.account.normalSide,
      status: row.account.status,
    }
  }

  /** 指定の勘定科目の最新の版を返し、読んだ版を監査に残す。無い科目は返さない。 */
  async execute(props: Props) {
    return (await this.read(props)).map((row) => this.head(row))
  }

  /** 科目が明細の各月に使えるかと、書き込みまで科目の版が同じかを確かめる条件。 */
  async authorizeMonths(lines: readonly { account_id: string; month: string }[]) {
    const rows = await this.read({ accountIds: lines.map((line) => line.account_id) })
    const accounts = new Map(rows.map((row) => [row.id, row.account]))
    const active = lines.every((line) => accounts.get(line.account_id)?.isUsableInMonth(line.month))
    const versions = rows.map((row) => ({ id: row.id, revision: row.revision }))

    return {
      active,
      guard: batchGuard(
        this.c.env.DB,
        sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(versions)}) requested
      WHERE (SELECT MAX(a.revision) FROM ${journalAccountRevisions} a WHERE a.record_id=json_extract(requested.value,'$.id')) IS NOT json_extract(requested.value,'$.revision'))`,
      ),
    }
  }

  private async read(props: Props) {
    const access = this.c.var.revisions.access

    const result = (
      await this.c.env.DB.batch([this.statement([...new Set(props.accountIds)]), ...access.guards])
    )[0]

    const accounts = (result?.results ?? []).map((row) => this.parse(row))

    await access.disclose(
      "journal_account",
      accounts.map((account) => ({ id: account.id, revision: account.revision })),
    )

    return accounts
  }
}
