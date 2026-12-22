import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import {
  objectiveIndicatorRevisions as indicators,
  objectiveMeasurementRevisions as measurements,
} from "@open-base/core/database/schema/goal/objective/objectives"
import { objectiveIndicatorSnapshotSchema } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import {
  objectiveMeasurementSnapshotSchema,
  type ObjectiveMeasurementEntity,
  type ObjectiveMeasurementSnapshot,
} from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"
import { latestObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/latest-objective-sql"
import { visibleObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/visible-objective-sql"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: measurements, target: null }
const parse = (row: { snapshot_json: string }) =>
  objectiveMeasurementSnapshotSchema.parse(JSON.parse(row.snapshot_json))

type ObjectiveMeasurementQuery = CatalogQuery &
  Readonly<{ objective_id?: string; indicator_id?: string; from?: string; to?: string }>

/** 実績値が指す版の指標の定義。定義を改定した後も、記録した時点の定義で読めるように実績値に付けて返す。 */
type Definition = Readonly<{
  revision: number
  name: string
  definition: string
  unit: string
  method: string
  scale: number
  target: string
}>

export class ObjectiveMeasurementRepository {
  constructor(private readonly c: Context) {}

  /**
   * 読む人が閲覧の範囲に入る目標の実績値だけを返す。各版に、記録した時点の指標の定義を付ける。
   * `from` と `to` は実績の時点で絞る。
   */
  async list(query: ObjectiveMeasurementQuery, viewer: ObjectiveViewer) {
    const objective = sql`json_extract(current.snapshot_json, '$.objective_id')`
    const measuredOn = sql`json_extract(current.snapshot_json, '$.measured_on')`
    const conditions: SQL[] = [visibleObjectiveSql(objective, viewer)]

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

    const rows = await this.c.var.revisions.read<ObjectiveMeasurementSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.evidence')), lower(${search})) > 0`,
        scope: sql.join(conditions, sql` AND `),
      },
      query,
    )

    const definitions = await this.definitions(
      rows.map((row) => ({ id: row.indicator_id, revision: row.indicator_revision })),
    )

    return rows.map((row) => ({
      ...row,
      definition: definitions.get(`${row.indicator_id}:${row.indicator_revision}`) ?? null,
    }))
  }

  /** 指標の版を一度に読む。 */
  private async definitions(pairs: ReadonlyArray<{ id: string; revision: number }>) {
    const unique = [...new Map(pairs.map((pair) => [`${pair.id}:${pair.revision}`, pair])).values()]

    if (unique.length === 0) {
      return new Map<string, Definition>()
    }

    const result = (
      await this.c.env.DB.batch<{ record_id: string; revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT found.record_id, found.revision, found.snapshot_json FROM ${indicators} found
            WHERE EXISTS (SELECT 1 FROM json_each(${JSON.stringify(unique)}) pair
              WHERE json_extract(pair.value, '$.id') = found.record_id
                AND json_extract(pair.value, '$.revision') = found.revision)`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const rows = result?.results ?? []

    return new Map<string, Definition>(
      rows.map((row) => {
        const indicator = objectiveIndicatorSnapshotSchema.parse(JSON.parse(row.snapshot_json))

        return [
          `${row.record_id}:${row.revision}`,
          {
            revision: row.revision,
            name: indicator.name,
            definition: indicator.definition,
            unit: indicator.unit,
            method: indicator.method,
            scale: indicator.scale,
            target: indicator.target,
          },
        ]
      }),
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(measurements, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /**
   * 版を一つ足す。測る目標が有効なままで、記録する人の閲覧の範囲に入ることを、権限の再確認として同じバッチで確かめる。
   */
  save(measurement: ObjectiveMeasurementEntity, key: string, viewer: ObjectiveViewer) {
    const command = {
      id: measurement.id,
      expected_revision: measurement.baseRevision,
      indicator_id: measurement.indicatorId,
      indicator_revision: measurement.indicatorRevision,
      measured_on: measurement.measuredOn,
      value: measurement.value,
      evidence: measurement.evidence,
      source: measurement.source,
      action: measurement.action,
      objective_id: measurement.objectiveId,
      recorded_by: measurement.recordedBy,
      status: measurement.status,
      reason: measurement.reason,
    }

    const objectiveId = sql`${measurement.objectiveId}`

    const active = latestObjectiveSql(
      objectiveId,
      sql`json_extract(scope.snapshot_json, '$.status') = 'active'`,
    )

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          sql`(${active}) AND (${visibleObjectiveSql(objectiveId, viewer)})`,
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

    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  /**
   * 実績値を全ての版ごと消す。測る目標を閲覧できる人なら消せる。
   */
  delete(command: RevisionToDelete, viewer: ObjectiveViewer) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: visibleObjectiveSql(
        sql`json_extract(${measurements.snapshotJson}, '$.objective_id')`,
        viewer,
      ),
    })
  }
}
