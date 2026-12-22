import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { objectiveIndicatorRevisions as indicators } from "@open-base/core/database/schema/goal/objective/objectives"
import {
  objectiveIndicatorSnapshotSchema,
  type ObjectiveIndicatorEntity,
  type ObjectiveIndicatorSnapshot,
} from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import type { ObjectiveMeasurementDefinition } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"
import { latestObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/latest-objective-sql"
import { objectiveManagerSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/objective-manager-sql"
import { visibleObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/visible-objective-sql"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: indicators, target: null }
const parse = (row: { snapshot_json: string }) =>
  objectiveIndicatorSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class ObjectiveIndicatorRepository {
  constructor(private readonly c: Context) {}

  /** 読む人が閲覧の範囲に入る目標の指標だけを返す。`objective_id` で目標に絞る。 */
  list(query: CatalogQuery & { objective_id?: string }, viewer: ObjectiveViewer) {
    const objective = sql`json_extract(current.snapshot_json, '$.objective_id')`
    const conditions: SQL[] = [visibleObjectiveSql(objective, viewer)]

    if (query.objective_id !== undefined) {
      conditions.push(sql`${objective} = ${query.objective_id}`)
    }

    return this.c.var.revisions.read<ObjectiveIndicatorSnapshot>(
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 実績値が指す版の指標と、指標の最新の版の番号を一度に読む。 */
  async definition(id: string, revision: number): Promise<ObjectiveMeasurementDefinition> {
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
      indicator: row ? parse(row) : null,
      latestRevision: typeof top === "number" ? top : null,
    }
  }

  /**
   * 版を一つ足す。記録する人が測る目標を登録した人か今の責任者で、目標が有効なままであることを、権限の再確認として同じ
   * バッチで確かめる。
   */
  save(indicator: ObjectiveIndicatorEntity, key: string, viewer: ObjectiveViewer) {
    const command = {
      id: indicator.id,
      expected_revision: indicator.baseRevision,
      objective_id: indicator.objectiveId,
      name: indicator.name,
      definition: indicator.definition,
      unit: indicator.unit,
      method: indicator.method,
      scale: indicator.scale,
      target: indicator.target,
      action: indicator.action,
      status: indicator.status,
      reason: indicator.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          latestObjectiveSql(
            sql`${indicator.objectiveId}`,
            sql`json_extract(scope.snapshot_json, '$.status') = 'active' AND ${objectiveManagerSql(viewer.employeeId)}`,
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

    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  /**
   * 指標を全ての版ごと消す。測る目標を閲覧できる人なら消せる。実績値が
   * 残る指標は trigger が拒否する。
   */
  delete(command: RevisionToDelete, viewer: ObjectiveViewer) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: visibleObjectiveSql(
        sql`json_extract(${indicators.snapshotJson}, '$.objective_id')`,
        viewer,
      ),
    })
  }
}
