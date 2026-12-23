import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { objectiveMeasurementRevisions as measurements } from "@open-base/core/database/schema/goal/objective"
import { ObjectiveMeasurementEntity } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import { ObjectiveMeasurementValue } from "@open-base/core/goal/objective/domain/values/objective-measurement.value"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/values/objective-viewer.value"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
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
  indicator_id: z.string(),
  indicator_revision: z.number(),
  measured_on: z.string(),
  value: z.string(),
  evidence: z.string(),
  source: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("manual") }),
    z.strictObject({ kind: z.literal("import"), origin: z.string(), retrieved_at: z.string() }),
  ]),
  action: z.enum(["record", "correct", "void"]),
  objective_id: z.uuid(),
  recorded_by: z.uuid(),
  status: z.enum(["recorded", "void"]),
  reason: z.string().optional(),
})

const storage = { table: measurements, target: null }

type ObjectiveMeasurementQuery = CatalogQuery &
  Readonly<{ objective_id?: string; indicator_id?: string; from?: string; to?: string }>

export class ObjectiveMeasurementRepository {
  constructor(private readonly c: Context) {}

  /**
   * 読む人が閲覧の範囲に入る目標の実績値だけを返す。各版に、記録した時点の指標の定義を付ける。
   * `from` と `to` は実績の時点で絞る。
   */
  async list(query: ObjectiveMeasurementQuery, viewer: ObjectiveViewer) {
    const objective = sql`json_extract(current.snapshot_json, '$.objective_id')`
    const measuredOn = sql`json_extract(current.snapshot_json, '$.measured_on')`
    const conditions: SQL[] = [new ObjectiveRepository(this.c).visibleTo(objective, viewer)]

    if (query.objective_id !== undefined) {
      conditions.push(sql`${objective} = ${query.objective_id}`)
    }

    if (query.indicator_id !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.indicator_id') = ${query.indicator_id}`,
      )
    }

    if (query.from !== undefined) {
      conditions.push(sql`${measuredOn} >= ${query.from}`)
    }

    if (query.to !== undefined) {
      conditions.push(sql`${measuredOn} <= ${query.to}`)
    }

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.evidence')), lower(${search})) > 0`,
        scope: sql.join(conditions, sql` AND `),
      },
      query,
    )

    const indicators = await new ObjectiveIndicatorRepository(this.c).versions(
      rows.map((row) => ({ id: row.indicator_id, revision: row.indicator_revision })),
    )

    // 定義を改定した後も、記録した時点の定義で読めるように、指す版の定義を付けて返す。
    const definitions = new Map(
      indicators.map((indicator) => [
        `${indicator.id}:${indicator.revision}`,
        {
          revision: indicator.revision,
          name: indicator.version.name,
          definition: indicator.version.definition,
          unit: indicator.version.unit,
          method: indicator.version.method,
          scale: indicator.version.scale,
          target: indicator.version.target,
        },
      ]),
    )

    return rows.map((row) => ({
      ...row,
      definition: definitions.get(`${row.indicator_id}:${row.indicator_revision}`) ?? null,
    }))
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(measurements, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /**
   * 版を一つ足す。測る目標が有効なままで、記録する人の閲覧の範囲に入ることを、権限の再確認として同じバッチで確かめる。
   */
  save(measurement: ObjectiveMeasurementEntity, key: string, viewer: ObjectiveViewer) {
    const objectives = new ObjectiveRepository(this.c)
    const objectiveId = sql`${measurement.objectiveId}`

    return this.c.var.revisions.save(storage, {
      command: this.toRow(measurement),
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          sql`(${objectives.active(objectiveId)}) AND (${objectives.visibleTo(objectiveId, viewer)})`,
        ),
      ],
    })
  }

  /** 実績値の最新の版。 */
  async latest(id: string) {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${measurements} WHERE record_id = ${id}
          ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  /**
   * 実績値を全ての版ごと消す。測る目標を閲覧できる人なら消せる。
   */
  delete(command: RevisionToDelete, viewer: ObjectiveViewer) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: new ObjectiveRepository(this.c).visibleTo(
        sql`json_extract(${measurements.snapshotJson}, '$.objective_id')`,
        viewer,
      ),
    })
  }

  private toRow(measurement: ObjectiveMeasurementEntity): z.infer<typeof rowSchema> {
    return {
      id: measurement.id,
      expected_revision: measurement.version.expected_revision,
      indicator_id: measurement.version.indicator_id,
      indicator_revision: measurement.version.indicator_revision,
      measured_on: measurement.version.measured_on,
      value: measurement.version.value,
      evidence: measurement.version.evidence,
      source: measurement.version.source,
      action: measurement.version.action,
      objective_id: measurement.objectiveId,
      recorded_by: measurement.recordedBy,
      status: measurement.status,
      reason: measurement.version.reason,
    }
  }

  /** 保存したJSONから実績値の版を組み立てる。状態は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    const measurement = new ObjectiveMeasurementEntity({
      version: new ObjectiveMeasurementValue(
        omitKeys(row, ["objective_id", "recorded_by", "status"]),
      ),
      objectiveId: row.objective_id,
      recordedBy: row.recorded_by,
    })

    if (measurement.status !== row.status) {
      throw new Error("inconsistent objective measurement")
    }

    return measurement
  }
}
