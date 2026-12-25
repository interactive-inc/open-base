import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions } from "@open-base/core/database/schema/commerce/opportunity"
import { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"
import { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  customer_id: z.string().nullable(),
  stage_id: z.string(),
  close_on: z.string().nullable(),
  amount_yen: z.number().nullable(),
  loss_reason: z.string().optional(),
  reason: z.string().optional(),
})

const storage = { table: opportunityCatalogRevisions, target: null }

type OpportunityQuery = CatalogQuery & Readonly<{ stage_id?: string }>

export class OpportunityRepository {
  constructor(private readonly c: Context) {}

  /** 商談の最新の版か、一つの商談のすべての版を返す。`stage_id` は、返す版がその段階にいる商談に絞る。 */
  list(query: OpportunityQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.customer_id')=${search}`,
        ...(query.stage_id === undefined
          ? {}
          : { scope: sql`json_extract(current.snapshot_json, '$.stage_id') = ${query.stage_id}` }),
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(opportunityCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      latest: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  /** 最新の版の番号。記録が無ければ null。 */
  async latestRevision(id: string): Promise<number | null> {
    const rows = await this.list({ id, history: false, offset: 0, limit: 1 })

    return rows[0]?.revision ?? null
  }

  save(opportunity: OpportunityEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(opportunity),
      key,
    })
  }

  /** 商談を全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(opportunity: OpportunityEntity): z.infer<typeof rowSchema> {
    return {
      id: opportunity.id,
      expected_revision: opportunity.version.expected_revision,
      name: opportunity.version.name,
      customer_id: opportunity.version.customer_id,
      stage_id: opportunity.version.stage_id,
      close_on: opportunity.version.close_on,
      amount_yen: opportunity.version.amount_yen,
      loss_reason: opportunity.version.loss_reason,
      reason: opportunity.version.reason,
    }
  }

  private restore(json: string) {
    return new OpportunityEntity({
      version: new OpportunityChangeValue(rowSchema.parse(JSON.parse(json))),
    })
  }
}
