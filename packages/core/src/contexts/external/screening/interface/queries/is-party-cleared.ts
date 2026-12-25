import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { screeningRevisions as screenings } from "@open-base/core/database/schema/external/screening"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"

const current = alias(screenings, "current")

type Props = Readonly<{ type: "organization" | "person"; id: string; on: string }>

/**
 * 社外の組織か人物の確認が、ある日に済んでいるか。その日までに確認した一番新しい結果（同じ日なら後から記録した方）が、懸念の
 * 見つからなかったもので、その日もまだ有効なときだけ真を返す。確認していない、懸念があった、期限が切れたのどれかは返さない。
 * 後の結果に懸念があれば、期限が切れても、前の結果には戻らない。
 */
export class IsPartyCleared {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
        SELECT json_extract(current.snapshot_json, '$.result') = 'clear'
          AND coalesce(json_extract(current.snapshot_json, '$.valid_until'), ${props.on}) >= ${props.on}
        FROM ${screenings} current
        WHERE json_extract(current.snapshot_json, '$.subject.id') = ${props.id}
          AND json_extract(current.snapshot_json, '$.subject.type') = ${props.type}
          AND json_extract(current.snapshot_json, '$.status') = 'completed'
          AND json_extract(current.snapshot_json, '$.checked_on') <= ${props.on}
          AND ${isLatestCatalogRevision({ table: screenings }, current)}
        ORDER BY json_extract(current.snapshot_json, '$.checked_on') DESC, current.recorded_at DESC, current.record_id DESC
        LIMIT 1
      ) IS 1`,
    )
  }
}
