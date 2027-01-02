import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/contract/contract"
import { ContractTermsValue } from "@open-base/core/contract/contract/domain/values/contract-terms.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { z } from "zod"

type Props = Readonly<{ id: string }>

const rowSchema = z.object({
  revision: z.number().int().positive(),
  status: z.string(),
  change_type: z.string().nullable(),
  effective_on: z.string().nullable(),
  counterparty_id: z.string(),
  counterparty_role: z.string().nullable(),
  concluded_on: z.string().nullable(),
  starts_on: z.string(),
  ends_on: z.string().nullable(),
  terminated_on: z.string().nullable(),
  pricing: z.string().nullable(),
})

/** 契約の全ての版から、いつどの版の条件が効くかを読む。`guard` は、読んだ後に版が増えたら保存を取り消す。 */
export class ReadContractTerms {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const db = this.c.env.DB

    const results = await db.batch<Record<string, unknown>>([
      toD1Statement(
        db,
        sql`SELECT revision,
        json_extract(snapshot_json, '$.status') AS status,
        json_extract(snapshot_json, '$.change.type') AS change_type,
        json_extract(snapshot_json, '$.change.effective_on') AS effective_on,
        json_extract(snapshot_json, '$.counterparty_id') AS counterparty_id,
        json_extract(snapshot_json, '$.counterparty_role') AS counterparty_role,
        json_extract(snapshot_json, '$.concluded_on') AS concluded_on,
        json_extract(snapshot_json, '$.starts_on') AS starts_on,
        json_extract(snapshot_json, '$.ends_on') AS ends_on,
        json_extract(snapshot_json, '$.termination.terminated_on') AS terminated_on,
        json_extract(snapshot_json, '$.pricing') AS pricing
        FROM ${contracts} WHERE record_id = ${props.id} ORDER BY revision`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const rows = z.array(rowSchema).safeParse(results[0]?.results)
    const head = rows.data?.at(-1)

    if (!rows.success || !head) {
      return null
    }

    return {
      terms: new ContractTermsValue({
        versions: rows.data.map((row) => ({
          ...row,
          change: {
            type: row.change_type ?? "corrected",
            effective_on: row.effective_on ?? undefined,
          },
          counterparty_role: row.counterparty_role ?? "customer",
          pricing: row.pricing ?? '{"method":"none"}',
        })),
      }),
      guard: batchGuard(
        db,
        sql`(SELECT max(revision) FROM ${contracts} WHERE record_id = ${props.id}) = ${head.revision}`,
      ),
    }
  }
}
