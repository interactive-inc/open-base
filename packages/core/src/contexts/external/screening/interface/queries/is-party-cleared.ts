import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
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
    return sql`(SELECT ${IsPartyCleared.latest(props)}) IS 1`
  }

  /** 確認を読める人には、判定に使った全件の版と一番早い有効期限も示す。 */
  async review(props: Props) {
    const facts = sql`, json_extract(party_screening.snapshot_json, '$.checked_on') AS checked_on,
      min(json_extract(party_screening.snapshot_json, '$.valid_until')) AS valid_until,
      json_group_array(json_object('id',party_screening.record_id,'revision',party_screening.revision)) AS sources`

    const batch = await this.c.env.DB.batch<{
      cleared: number
      checked_on: string
      valid_until: string | null
      sources: string
    }>([
      toD1Statement(this.c.env.DB, sql`SELECT ${IsPartyCleared.latest(props, facts)}`),
      ...this.c.var.revisions.access.guards,
    ])

    const row = batch[0]?.results[0]
    const sources: { id: string; revision: number }[] = row ? JSON.parse(row.sources) : []

    if (sources.length) {
      await this.c.var.revisions.access.disclose("screening", sources)
    }

    return {
      as_of: props.on,
      status: row?.cleared === 1 ? "clear" : "review",
      checked_on: row?.checked_on ?? null,
      valid_until: row?.valid_until ?? null,
      sources,
    }
  }

  private static latest(
    props: Readonly<{ id: string | SQL; type: Props["type"] | SQL; on: string }>,
    facts: SQL = sql``,
  ) {
    return sql`min(json_extract(party_screening.snapshot_json, '$.result') = 'clear'
          AND coalesce(json_extract(party_screening.snapshot_json, '$.valid_until'), ${props.on}) >= ${props.on}) AS cleared ${facts}
        FROM ${screenings} party_screening
        WHERE json_extract(party_screening.snapshot_json, '$.subject.id') = ${props.id}
          AND json_extract(party_screening.snapshot_json, '$.subject.type') = ${props.type}
          AND json_extract(party_screening.snapshot_json, '$.status') = 'completed'
          AND json_extract(party_screening.snapshot_json, '$.checked_on') <= ${props.on}
          AND ${isLatestCatalogRevision({ table: screenings }, screening)}
        GROUP BY json_extract(party_screening.snapshot_json, '$.checked_on')
        ORDER BY json_extract(party_screening.snapshot_json, '$.checked_on') DESC
        LIMIT 1`
  }
}
