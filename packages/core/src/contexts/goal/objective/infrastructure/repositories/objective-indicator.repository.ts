import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { objectiveIndicatorRevisions as indicators } from "@open-base/core/database/schema/goal/objective"
import { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/values/objective-viewer.value"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

/** 保存した版のJSONの形。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  objective_id: z.string(),
  name: z.string(),
  definition: z.string(),
  unit: z.string(),
  method: z.string(),
  scale: z.number(),
  target: z.string(),
  action: z.enum(["define", "revise", "retire"]),
  status: z.enum(["active", "retired"]),
  reason: z.string().optional(),
})

const storage = { table: indicators, target: null }

export class ObjectiveIndicatorRepository {
  constructor(private readonly c: Context) {}

  /** 読む人が閲覧の範囲に入る目標の指標だけを返す。`objective_id` で目標に絞る。 */
  list(query: CatalogQuery & { objective_id?: string }, viewer: ObjectiveViewer) {
    const objective = sql`json_extract(current.snapshot_json, '$.objective_id')`
    const conditions: SQL[] = [new ObjectiveRepository(this.c).visibleTo(objective, viewer)]

    if (query.objective_id !== undefined) {
      conditions.push(sql`${objective} = ${query.objective_id}`)
    }

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.definition')), lower(${search})) > 0`,
        scope: sql.join(conditions, sql` AND `),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(indicators, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 実績値が指す版の指標と、指標の最新の版の番号を一度に読む。 */
  async definition(id: string, revision: number) {
    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${indicators} WHERE record_id = ${id} AND revision = ${revision}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT max(revision) AS revision FROM ${indicators} WHERE record_id = ${id}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const found = batch2[0]
    const latest = batch2[1]
    const row = found?.results[0] as { snapshot_json: string } | undefined
    const top = latest?.results[0]?.revision

    return {
      indicator: row ? this.restore(row) : null,
      latestRevision: typeof top === "number" ? top : null,
    }
  }

  /** 指定した版の指標を一度に読む。実績値に、記録した時点の定義を付けるときに使う。 */
  async versions(pairs: ReadonlyArray<{ id: string; revision: number }>) {
    const unique = [...new Map(pairs.map((pair) => [`${pair.id}:${pair.revision}`, pair])).values()]

    if (unique.length === 0) {
      return []
    }

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT found.snapshot_json FROM ${indicators} found
            WHERE EXISTS (SELECT 1 FROM json_each(${JSON.stringify(unique)}) pair
              WHERE json_extract(pair.value, '$.id') = found.record_id
                AND json_extract(pair.value, '$.revision') = found.revision)`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => this.restore(row))
  }

  /**
   * 版を一つ足す。記録する人が測る目標を登録した人か今の責任者で、目標が有効なままであることを、権限の再確認として同じ
   * バッチで確かめる。
   */
  save(indicator: ObjectiveIndicatorEntity, key: string, viewer: ObjectiveViewer) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(indicator),
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          new ObjectiveRepository(this.c).managedBy(
            sql`${indicator.version.objective_id}`,
            viewer.employeeId,
          ),
        ),
      ],
    })
  }

  /** 指標の最新の版。 */
  async latest(id: string) {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${indicators} WHERE record_id = ${id}
          ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  /**
   * 指標を全ての版ごと消す。測る目標を閲覧できる人なら消せる。実績値が
   * 残る指標は trigger が拒否する。
   */
  delete(command: RevisionToDelete, viewer: ObjectiveViewer) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: new ObjectiveRepository(this.c).visibleTo(
        sql`json_extract(${indicators.snapshotJson}, '$.objective_id')`,
        viewer,
      ),
    })
  }

  private toRow(indicator: ObjectiveIndicatorEntity): z.infer<typeof rowSchema> {
    return {
      id: indicator.id,
      expected_revision: indicator.version.expected_revision,
      objective_id: indicator.version.objective_id,
      name: indicator.version.name,
      definition: indicator.version.definition,
      unit: indicator.version.unit,
      method: indicator.version.method,
      scale: indicator.version.scale,
      target: indicator.version.target,
      action: indicator.version.action,
      status: indicator.status,
      reason: indicator.version.reason,
    }
  }

  /** 保存したJSONから指標の版を組み立てる。状態は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    const indicator = new ObjectiveIndicatorEntity({
      version: new ObjectiveIndicatorValue(omitKeys(row, ["status"])),
    })

    if (indicator.status !== row.status) {
      throw new Error("inconsistent objective indicator")
    }

    return indicator
  }
}
