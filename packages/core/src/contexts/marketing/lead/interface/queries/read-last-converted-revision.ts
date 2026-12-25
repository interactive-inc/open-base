import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { leadRevisions as leads } from "@open-base/core/database/schema/marketing/lead"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ id: string; revision: number }>

/**
 * 渡した版までで、取引を始めた状態だった最後の版の番号。無ければ 0。まだ始めていない間にリードを直しても変わらず、始めてから
 * 状態を戻すと進む。途中で止まった取引開始の続きと、取り消した後の始め直しを見分けるために使う。
 */
export class ReadLastConvertedRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<number> {
    const result = (
      await this.c.env.DB.batch<{ revision: number | null }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT max(revision) AS revision FROM ${leads}
            WHERE record_id = ${props.id} AND revision <= ${props.revision}
              AND json_extract(snapshot_json, '$.status') = 'converted'`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.revision ?? 0
  }
}
