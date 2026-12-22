import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { journalAccountRevisions as accounts } from "@open-base/core/database/schema/accounting/journal/journals"
import { toJournalAccountHead } from "@open-base/core/accounting/journal/interface/queries/utils"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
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
      FROM ${accounts} a
      WHERE a.record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
        AND a.revision = (SELECT max(head.revision) FROM ${accounts} head WHERE head.record_id = a.record_id)
      ORDER BY a.record_id`,
    )
  }

  /**
   * 指定の勘定科目の最新の版を返す。無い科目は返さない。返す文は、読んだ科目に版が足されたら同じバッチ全体を取り消す
   * ので、他のcontextが科目を指す記録の保存に並べると、保存の時まで科目が取り消されていないことを確かめられる。
   */
  async execute(props: Props) {
    const ids = [...new Set(props.accountIds)]

    const result = (
      await this.c.env.DB.batch<{ id: string; revision: number; snapshot_json: string }>([
        this.statement(ids),
      ])
    )[0]

    const found = (result?.results ?? []).map(toJournalAccountHead)
    const expected = JSON.stringify(found.map((account) => [account.id, account.revision]))

    return {
      accounts: found,
      guard: batchGuard(
        this.c.env.DB,
        sql`NOT EXISTS (
        SELECT 1 FROM json_each(${expected}) item
        WHERE (SELECT max(head.revision) FROM ${accounts} head
          WHERE head.record_id = json_extract(item.value, '$[0]')) IS NOT json_extract(item.value, '$[1]')
      )`,
      ),
    }
  }
}
