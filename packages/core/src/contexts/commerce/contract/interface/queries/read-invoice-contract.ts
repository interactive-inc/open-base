import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/commerce/contract"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { z } from "zod"

type Props = Readonly<{
  id: string
  revision: number
  customerId: string
  from: string
  to: string
}>

const amount = z.number().int().nonnegative()
const pricing = z.discriminatedUnion("method", [
  z.object({ method: z.literal("none") }),
  z.object({ method: z.literal("fixed"), currency: z.string(), amount_minor: amount }),
  z.object({
    method: z.literal("recurring"),
    currency: z.string(),
    amount_minor: amount,
    interval: z.enum(["monthly", "quarterly", "yearly"]),
  }),
  z.object({ method: z.literal("unit"), currency: z.string(), unit_minor: amount }),
])

/** 請求期間の始端と終端を同じ時点で確認する。後から条件が変わった版での請求は許さない。 */
export class ReadInvoiceContract {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const db = this.c.env.DB

    const results = await db.batch<Record<string, unknown>>([
      toD1Statement(
        db,
        sql`SELECT head.revision AS revision,
        json_extract(chosen.snapshot_json, '$.pricing') AS pricing,
        json_extract(chosen.snapshot_json,'$.starts_on') AS anchor
        FROM ${contracts} chosen
        JOIN ${contracts} head ON head.record_id=chosen.record_id
          AND head.revision=(SELECT max(revision) FROM ${contracts} WHERE record_id=chosen.record_id)
        WHERE chosen.record_id=${props.id} AND chosen.revision=${props.revision}
          AND json_extract(chosen.snapshot_json,'$.counterparty_id')=${props.customerId}
          AND json_extract(head.snapshot_json,'$.counterparty_id')=${props.customerId}
          AND json_extract(chosen.snapshot_json,'$.status')='active'
          AND json_extract(head.snapshot_json,'$.status')='active'
          AND coalesce(json_extract(chosen.snapshot_json,'$.counterparty_role'),'customer')='customer'
          AND coalesce(json_extract(head.snapshot_json,'$.counterparty_role'),'customer')='customer'
          AND (json_extract(chosen.snapshot_json,'$.pricing.method') IS NOT 'recurring'
            OR json_extract(chosen.snapshot_json,'$.starts_on')=json_extract(head.snapshot_json,'$.starts_on'))
          AND json_extract(chosen.snapshot_json,'$.starts_on')<=${props.from}
          AND json_extract(head.snapshot_json,'$.starts_on')<=${props.from}
          AND coalesce(json_extract(chosen.snapshot_json,'$.ends_on'),${props.to})>=${props.to}
          AND coalesce(json_extract(head.snapshot_json,'$.ends_on'),${props.to})>=${props.to}
          AND json_extract(chosen.snapshot_json,'$.pricing') IS json_extract(head.snapshot_json,'$.pricing')`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const row = results[0]?.results[0]

    if (!row) {
      return null
    }

    const parsed = pricing.safeParse(
      row.pricing === null ? { method: "none" } : JSON.parse(z.string().parse(row.pricing)),
    )

    if (!parsed.success) {
      return null
    }

    return {
      ...props,
      pricing:
        parsed.data.method === "recurring"
          ? { ...parsed.data, anchor: z.iso.date().parse(row.anchor) }
          : parsed.data,
      guard: batchGuard(
        db,
        sql`(SELECT max(revision) FROM ${contracts} WHERE record_id=${props.id})=${z.number().int().parse(row.revision)}`,
      ),
    }
  }
}
