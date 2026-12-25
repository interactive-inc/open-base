import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { signatureRevisions as signatures } from "@open-base/core/database/schema/commerce/signature"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"

const current = alias(signatures, "current")

type Props = Readonly<{ type: "quotation" | "contract"; id: string; revision: number }>

/**
 * 見積か契約のその版への署名が済んでいるか。その版を指す記録が、取り消したものを除いて全て締結まで進んでいるときだけ真を返す。
 * 覚書のように、同じ版にもう一つ書類があって、その署名を待っている間は、済んだことにしない。ほかの版への署名は数えない。
 * 署名の後に中身を変えた版を、署名が済んだことにしないため。
 */
export class IsSignatureCompleted {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(SELECT min(json_extract(current.snapshot_json, '$.status') = 'completed')
        FROM ${signatures} current
        WHERE json_extract(current.snapshot_json, '$.subject.id') = ${props.id}
          AND json_extract(current.snapshot_json, '$.subject.type') = ${props.type}
          AND json_extract(current.snapshot_json, '$.subject.revision') = ${props.revision}
          AND json_extract(current.snapshot_json, '$.status') != 'cancelled'
          AND ${isLatestCatalogRevision({ table: signatures }, current)}) IS 1`,
    )
  }
}
