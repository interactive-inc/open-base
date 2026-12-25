import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityStageRevisions as stages } from "@open-base/core/database/schema/commerce/opportunity"
import { OpportunityStageEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity-stage.entity"
import { OpportunityStageChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-stage-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  outcome: z.enum(["open", "won", "lost"]),
  probability: z.number(),
  position: z.number(),
  status: z.enum(["active", "inactive"]),
  reason: z.string().optional(),
})

const storage = { table: stages, target: null }

/** 商談の段階の版を保存する。 */
export class OpportunityStageRepository {
  constructor(private readonly c: Context) {}

  /** 段階の最新の版を並び順に返す。履歴では、一つの段階のすべての版を新しい順に返す。 */
  async list(query: CatalogQuery) {
    const conditions = [
      query.history
        ? sql`1`
        : sql`current.revision = (SELECT max(latest.revision) FROM ${stages} latest WHERE latest.record_id = current.record_id)`,
    ]

    if (query.id !== undefined) {
      conditions.push(sql`current.record_id = ${query.id}`)
    }

    if (query.search !== undefined) {
      conditions.push(
        sql`instr(lower(json_extract(current.snapshot_json, '$.name')), lower(${query.search})) > 0`,
      )
    }

    const result = (
      await this.c.env.DB.batch<{
        record_id: string
        revision: number
        snapshot_json: string
        actor_account_id: string
        recorded_at: string
        request_id: string
      }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.record_id, current.revision, current.snapshot_json,
            current.actor_account_id, current.recorded_at, current.request_id
          FROM ${stages} current WHERE ${sql.join(conditions, sql` AND `)}
          ORDER BY ${query.history ? sql`current.revision DESC` : sql`json_extract(current.snapshot_json, '$.position'), current.record_id`}
          LIMIT ${query.limit} OFFSET ${query.offset}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => ({
      ...omitKeys(rowSchema.parse(JSON.parse(row.snapshot_json)), ["expected_revision"]),
      ...omitKeys(row, ["snapshot_json"]),
    }))
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(stages, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      latest: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  /** 段階の最新の版。記録が無ければ null。 */
  async latest(id: string): Promise<OpportunityStageEntity | null> {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT snapshot_json FROM ${stages} WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
    ).first<{ snapshot_json: string }>()

    return row ? this.restore(row.snapshot_json) : null
  }

  save(stage: OpportunityStageEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(stage), key })
  }

  /** 段階を全ての版ごと消す。商談のどれかの版が指す段階は、triggerが削除を拒否する。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(stage: OpportunityStageEntity): z.infer<typeof rowSchema> {
    return {
      id: stage.id,
      expected_revision: stage.version.expected_revision,
      name: stage.version.name,
      outcome: stage.version.outcome,
      probability: stage.version.probability,
      position: stage.version.position,
      status: stage.version.status,
      reason: stage.version.reason,
    }
  }

  private restore(json: string) {
    return new OpportunityStageEntity({
      version: new OpportunityStageChangeValue(rowSchema.parse(JSON.parse(json))),
    })
  }
}
