import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/commerce/contract"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { monthIntervalAt } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"

type Props = Readonly<{
  id: string
  revision: number
  supplierId: string
  currency: string
  orderedOn: string
  today: string
}>

const terms = z.object({
  revision: z.number().int().positive(),
  anchor: z.iso.date(),
  interval: z.enum(["monthly", "quarterly", "yearly"]).nullable(),
  amount: z.number().int().nonnegative(),
})

/** 指定版から最新版までの最小の契約額と発注日の属する周期。基準が途中で変わった古い版では承認を省かない。 */
export class ReadSupplierContractLimit {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const db = this.c.env.DB

    const result = await db.batch([
      toD1Statement(
        db,
        sql`SELECT max(revision) AS revision,
        min(json_extract(snapshot_json,'$.starts_on')) AS anchor,
        min(json_extract(snapshot_json,'$.pricing.interval')) AS interval,
        min(json_extract(snapshot_json,'$.pricing.amount_minor')) AS amount
      FROM ${contracts} WHERE record_id=${props.id} AND revision>=${props.revision}
      HAVING min(revision)=${props.revision}
        AND min((json_extract(snapshot_json,'$.counterparty_id')=${props.supplierId}
          AND json_extract(snapshot_json,'$.counterparty_role')='supplier'
          AND json_extract(snapshot_json,'$.status')='active'
          AND json_extract(snapshot_json,'$.pricing.currency')=${props.currency}
          AND json_extract(snapshot_json,'$.pricing.method') IN ('fixed','recurring')
          AND json_type(snapshot_json,'$.pricing.amount_minor')='integer'
          AND json_extract(snapshot_json,'$.starts_on')<=${props.orderedOn}
          AND coalesce(json_extract(snapshot_json,'$.ends_on'),'9999-12-31')>=${props.orderedOn}) IS 1)=1
        AND count(DISTINCT json_extract(snapshot_json,'$.pricing.method'))=1
        AND (min(json_extract(snapshot_json,'$.pricing.method'))='fixed' OR
          (count(DISTINCT json_extract(snapshot_json,'$.starts_on'))=1
           AND count(DISTINCT json_extract(snapshot_json,'$.pricing.interval'))=1))
        AND (SELECT json_extract(head.snapshot_json,'$.starts_on')<=${props.today}
          AND coalesce(json_extract(head.snapshot_json,'$.ends_on'),'9999-12-31')>=${props.today}
          FROM ${contracts} head WHERE head.record_id=${props.id} ORDER BY head.revision DESC LIMIT 1)`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const parsed = terms.safeParse(result[0]?.results[0])

    if (!parsed.success) {
      return null
    }

    const cycle = parsed.data.interval
      ? monthIntervalAt(
          parsed.data.anchor,
          props.orderedOn,
          ({ monthly: 1, quarterly: 3, yearly: 12 } as const)[parsed.data.interval],
        )
      : null

    if (parsed.data.interval && !cycle) {
      return null
    }

    return {
      amount: parsed.data.amount,
      cycle,
      guard: batchGuard(
        db,
        sql`(SELECT max(revision) FROM ${contracts} WHERE record_id=${props.id})=${parsed.data.revision}`,
      ),
    }
  }
}
