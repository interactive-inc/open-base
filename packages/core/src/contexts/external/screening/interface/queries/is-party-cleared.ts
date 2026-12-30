import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { screeningRevisions as screenings } from "@open-base/core/database/schema/external/screening"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"

const screening = alias(screenings, "party_screening")

type Props = Readonly<{ type: "organization" | "person"; id: string; on: string }>

/**
 * 社外の組織か人物の確認が、ある日に済んでいるか。その日までに確認した一番新しい日の結果が、どれも懸念の見つからなかったもので、
 * その日もまだ有効なときだけ真を返す。同じ日の結果は、記録した順では選ばない。後から直した方が新しく見えて、もう一方の懸念が
 * 隠れるため。確認していない、懸念があった、期限が切れたのどれかは返さない。後の結果に懸念があれば、期限が切れても、前の結果
 * には戻らない。
 */
export class IsPartyCleared {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(this.c.env.DB, IsPartyCleared.condition(props))
  }

  /** 外側の行の相手を渡せば、ほかの項目と同じ文で結果だけを読める。 */
  static condition(
    props: Readonly<{ id: string | SQL; type: Props["type"] | SQL; on: string }>,
  ): SQL {
    return sql`(
        SELECT min(json_extract(party_screening.snapshot_json, '$.result') = 'clear'
          AND coalesce(json_extract(party_screening.snapshot_json, '$.valid_until'), ${props.on}) >= ${props.on})
        FROM ${screenings} party_screening
        WHERE json_extract(party_screening.snapshot_json, '$.subject.id') = ${props.id}
          AND json_extract(party_screening.snapshot_json, '$.subject.type') = ${props.type}
          AND json_extract(party_screening.snapshot_json, '$.status') = 'completed'
          AND json_extract(party_screening.snapshot_json, '$.checked_on') <= ${props.on}
          AND ${isLatestCatalogRevision({ table: screenings }, screening)}
        GROUP BY json_extract(party_screening.snapshot_json, '$.checked_on')
        ORDER BY json_extract(party_screening.snapshot_json, '$.checked_on') DESC
        LIMIT 1
      ) IS 1`
  }
}
