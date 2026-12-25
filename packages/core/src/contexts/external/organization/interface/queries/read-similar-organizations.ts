import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import {
  organizationHeads as heads,
  organizationRevisions as organizations,
} from "@open-base/core/database/schema/external/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ name: string; corporateNumber: string | null }>

/**
 * これから登録する組織と同じかもしれない組織の識別子を、識別子の順に返す。最新の版の法人番号か、名称か別名の全体が一致する
 * 組織で、名称は空白と英字の大文字と小文字の違いを無視する。同じ名前の別の組織もあるので、どれかを選ばず、使う側が人に
 * 確かめる。版の本文を読まず、索引 `organization_search` を一度だけ通して選ぶ。
 */
export class ReadSimilarOrganizations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<string[]> {
    const name = this.plain(sql`${props.name}`)

    const result = (
      await this.c.env.DB.batch<{ id: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT matched.record_id AS id FROM ${organizations} matched INDEXED BY organization_search
            CROSS JOIN ${heads} head ON head.record_id = matched.record_id AND head.revision = matched.revision
            WHERE json_extract(matched.snapshot_json, '$.corporate_number') = ${props.corporateNumber}
              OR ${this.plain(sql`json_extract(matched.snapshot_json, '$.name')`)} = ${name}
              OR EXISTS (SELECT 1 FROM json_each(json_extract(matched.snapshot_json, '$.aliases')) alias
                WHERE ${this.plain(sql`alias.value`)} = ${name})
            ORDER BY matched.record_id`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => row.id)
  }

  /** 空白を除き、英字を小文字にした名称。保存した名称と渡した名称を、同じ式でそろえる。 */
  private plain(name: SQL): SQL {
    return sql`replace(replace(lower(${name}), ' ', ''), '　', '')`
  }
}
