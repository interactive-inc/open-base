import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { targetProbabilityRevisions as probabilities } from "@open-base/core/database/schema/commerce/target"
import { TargetProbabilityChangeValue } from "@open-base/core/commerce/target/domain/values/target-probability-change.value"
import { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した確度の版。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  starts_on: z.string(),
  ends_on: z.string(),
  rates: z.strictObject({ lead: z.number(), qualified: z.number(), negotiating: z.number() }),
  action: z.enum(["define", "revise"]),
  reason: z.string().optional(),
})

const storage = { table: probabilities, target: null }

type TargetProbabilityQuery = CatalogQuery & Readonly<{ active_on?: string }>

export class TargetProbabilityRepository {
  constructor(private readonly c: Context) {}

  /** 期間の確度を一覧する。`active_on` はその日を期間に含む確度に絞る。 */
  list(query: TargetProbabilityQuery) {
    const scope: SQL | undefined =
      query.active_on === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.starts_on') <= ${query.active_on}
          AND json_extract(current.snapshot_json, '$.ends_on') >= ${query.active_on}`

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.reason')), lower(${search})) > 0`,
        scope,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(probabilities, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 期間がちょうど一致する確度の最新の版。 */
  async forPeriod(period: Readonly<{ starts_on: string; ends_on: string }>) {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.snapshot_json FROM ${probabilities} current
          WHERE current.record_id = (
            SELECT first.record_id FROM ${probabilities} first
            WHERE first.revision = 1
              AND json_extract(first.snapshot_json, '$.starts_on') = ${period.starts_on}
              AND json_extract(first.snapshot_json, '$.ends_on') = ${period.ends_on}
          )
          ORDER BY current.revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  save(probability: TargetProbabilityEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(probability),
      key,
    })
  }

  /** 確度を全ての版ごと消す。見込みの写しが指す確度は trigger が拒否する。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(probability: TargetProbabilityEntity): z.infer<typeof rowSchema> {
    return {
      id: probability.version.id,
      expected_revision: probability.version.expected_revision,
      starts_on: probability.version.starts_on,
      ends_on: probability.version.ends_on,
      rates: probability.version.rates,
      action: probability.version.action,
      reason: probability.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new TargetProbabilityEntity({
      version: new TargetProbabilityChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
